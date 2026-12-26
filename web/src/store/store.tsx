import { combineReducers, configureStore } from '@reduxjs/toolkit'
import aisReducer from './aisSlice'
import deskReducer from './deskSlice'
import importsReducer from './importSlice'
import libraryReducer from './librarySlice'
import memoryReducer from './memorySlice'
import sampleReducer from './sample/SampleSlice'

const rootReducer = combineReducers({
  library: libraryReducer,
  desk: deskReducer,
  imports: importsReducer,
  ais: aisReducer,
  memory: memoryReducer,
  sampleData: sampleReducer,
})

const store = configureStore({
  reducer: rootReducer,
  devTools: process.env.NODE_ENV !== 'production',
})

export type RootState = ReturnType<typeof rootReducer>
export type AppDispatch = typeof store.dispatch
export default store
