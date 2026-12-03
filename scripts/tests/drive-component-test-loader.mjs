import {registerHooks} from 'node:module';
// Node component assertions do not need browser stylesheet execution.
registerHooks({load(url,context,nextLoad){if(url.endsWith('.css'))return{format:'module',source:'export default {};',shortCircuit:true};return nextLoad(url,context);}});
