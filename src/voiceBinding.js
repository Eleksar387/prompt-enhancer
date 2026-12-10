// Which references can have a voice sample, and how one is assigned.
//
// A voice binds to a `key` stored on the audio itself (`subjectRef`): a reference
// image's content hash, or a RefMod's `refmod:<id>`. Only a Subject / Identity
// reference can speak; bindings to any other role (saved by older versions) are
// ignored by every reader.

export const canHaveVoice = (role) => (role || 'subject_identity') === 'subject_identity'

// One voice per key and one key per audio. An empty audioId clears the key.
export const assignVoice = (audios, key, audioId) => (audios || []).map(a => {
  if (a.id === audioId) return { ...a, subjectRef: key }
  if (a.subjectRef === key) return { ...a, subjectRef: null }
  return a
})
