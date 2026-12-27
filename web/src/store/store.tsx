import { combineReducers, configureStore } from '@reduxjs/toolkit'
import aisReducer from './aisSlice'
import deskReducer from './deskSlice'
import editsReducer from './editSlice'
import importsReducer from './importSlice'
import libraryReducer from './librarySlice'
import reads from './readsSlice'
import livingReducer from './livingSlice'
import memoryReducer from './memorySlice'

const rootReducer = combineReducers({
  reads,
  library: libraryReducer,
  desk: deskReducer,
  imports: importsReducer,
  edits: editsReducer,
  living: livingReducer,
  ais: aisReducer,
  memory: memoryReducer,
})

const store = configureStore({
  reducer: rootReducer,
  devTools: process.env.NODE_ENV !== 'production',
})

export type RootState = ReturnType<typeof rootReducer>
export type AppDispatch = typeof store.dispatch
export default store
