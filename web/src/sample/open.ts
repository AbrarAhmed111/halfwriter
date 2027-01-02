import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { SAMPLE } from '@/utils/storage'

/** Puts the sample story on the shelf, unless it is there already, and says where it is. What was changed in it stays. */
export async function openSample(page = 'write') {
  const here = store.getState().library.projects[SAMPLE]
  if (!here) {
    const { sampleStory } = await import('./story')
    store.dispatch(library.projectPut(sampleStory()))
  } else if (here.binned) store.dispatch(library.projectBinned({ id: SAMPLE }))
  return `/projects/${SAMPLE}/${page}`
}
