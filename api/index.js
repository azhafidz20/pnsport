// Vercel entry point only. Application code lives under backend/.
import {createHandler} from '../backend/src/http.mjs';
export default createHandler();
