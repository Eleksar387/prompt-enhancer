// The ZIP library is only needed when something is exported or sent to ComfyUI,
// so it is its own chunk, fetched the first time.
export async function newZip() {
  const { default: JSZip } = await import('jszip').catch((e) => {
    throw new Error(`The ZIP library could not be loaded (${e.message}). Reload the page and try again.`)
  })
  return new JSZip()
}
