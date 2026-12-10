# Prompt Enhancer Bridge — drop a Scriptwriter export .zip onto ComfyUI and
# get every clip's prompt + reference images patched into your own template
# workflow and queued, one /prompt submission per clip.
#
# Install: copy this whole folder into ComfyUI/custom_nodes/, restart ComfyUI.
# No pip install needed — everything here is Python stdlib + whatever a real
# ComfyUI install already ships (torch/numpy/Pillow, used only by nodes.py).
#
# See README.md for the template-workflow convention (PEClipPrompt /
# PEClipImage) and what "drop the zip" actually does.

import asyncio
import os
import traceback

from .nodes import NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS
from . import staging
from . import join
from . import takes

WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]


def _register_routes():
    # Deferred/guarded: importing `server` and touching PromptServer.instance
    # only works once ComfyUI's own server module has initialized it, which
    # is true by the time custom_nodes are loaded in a real ComfyUI process
    # — but stays defensive so importing this package elsewhere (e.g. the
    # offline tests) never crashes just because there's no running server.
    try:
        from aiohttp import web
        from server import PromptServer
        import folder_paths
    except Exception:
        return

    if PromptServer.instance is None:
        return

    routes = PromptServer.instance.routes

    def _runs_root():
        root = os.path.join(folder_paths.get_input_directory(), "prompt_enhancer_runs")
        os.makedirs(root, exist_ok=True)
        return root

    focused = []  # ComfyUI tabs running web/pe_bridge.js, last used last

    @routes.post("/prompt_enhancer/focus")
    async def focus(request):
        client_id = (await request.json()).get("clientId")
        if client_id:
            if client_id in focused:
                focused.remove(client_id)
            focused.append(client_id)
            del focused[:-20]
        return web.json_response({"ok": True})

    @routes.post("/prompt_enhancer/run_film")
    async def run_film(request):
        try:
            zip_bytes = await request.read()
            if not zip_bytes:
                return web.json_response({"error": "Empty upload."}, status=400)
            # ?send=1: the Prompt Enhancer app pushes a film; hand it to exactly one
            # tab (never a broadcast, or two open tabs would both render it).
            send = request.query.get("send")
            tab = staging.pick_tab(focused, PromptServer.instance.sockets) if send else None
            if send and not tab:
                return web.json_response({"error": "No ComfyUI tab is connected. Open ComfyUI in the browser (reload it if it was already open)."}, status=409)
            run_id, run_dir, manifest = staging.stage_zip(zip_bytes, _runs_root())
            payload = {"runId": run_id, "manifest": manifest}
            if send:
                PromptServer.instance.send_sync("pe_bridge.film", payload, tab)
                return web.json_response({"runId": run_id, "delivered": True})
            return web.json_response(payload)
        except staging.ManifestError as e:
            return web.json_response({"error": str(e)}, status=400)
        except Exception as e:
            traceback.print_exc()
            return web.json_response({"error": f"{type(e).__name__}: {e}"}, status=500)

    # A chained film's clips, joined into one new video next to them.
    @routes.post("/prompt_enhancer/join_film")
    async def join_film(request):
        try:
            data = await request.json()
            film = await asyncio.get_running_loop().run_in_executor(
                None, join.join_film, folder_paths.get_output_directory(), data.get("files"), data.get("title"))
            return web.json_response(film)
        except join.JoinError as e:
            return web.json_response({"error": str(e)}, status=400)
        except Exception as e:
            traceback.print_exc()
            return web.json_response({"error": f"{type(e).__name__}: {e}"}, status=500)

    # Iterative films: a copy of a take the browser can play.
    @routes.post("/prompt_enhancer/preview_clip")
    async def preview_clip(request):
        try:
            data = await request.json()
            preview = await asyncio.get_running_loop().run_in_executor(
                None, join.preview_clip, folder_paths.get_output_directory(), data.get("file"))
            return web.json_response(preview)
        except join.JoinError as e:
            return web.json_response({"error": str(e)}, status=400)
        except Exception as e:
            traceback.print_exc()
            return web.json_response({"error": f"{type(e).__name__}: {e}"}, status=500)

    # Iterative films: copy the chosen take's latent into the film's scene folder.
    @routes.post("/prompt_enhancer/approve_take")
    async def approve_take(request):
        try:
            data = await request.json()
            return web.json_response(takes.approve_take(
                folder_paths.get_output_directory(), data.get("latent"),
                data.get("film"), data.get("scene"), data.get("index")))
        except takes.TakeError as e:
            return web.json_response({"error": str(e)}, status=400)
        except Exception as e:
            traceback.print_exc()
            return web.json_response({"error": f"{type(e).__name__}: {e}"}, status=500)

    # Iterative films: delete one take's files, on the user's request in the app.
    @routes.post("/prompt_enhancer/delete_take")
    async def delete_take(request):
        try:
            data = await request.json()
            return web.json_response(await asyncio.get_running_loop().run_in_executor(
                None, takes.delete_take, folder_paths.get_output_directory(), data.get("film"),
                data.get("take"), data.get("video"), data.get("latent"), data.get("slot")))
        except takes.TakeError as e:
            return web.json_response({"error": str(e)}, status=400)
        except Exception as e:
            traceback.print_exc()
            return web.json_response({"error": f"{type(e).__name__}: {e}"}, status=500)


_register_routes()
