import { loadConfig, OpenAICompatibleModelProvider } from '../packages/core/src/index.js';
const config=loadConfig();
if(!config.PLANNER_API_KEY||!config.PLANNER_BASE_URL){console.log('Planner qwen3.7-plus: SKIP (not configured)');}else{const model=new OpenAICompatibleModelProvider({apiKey:config.PLANNER_API_KEY,baseUrl:config.PLANNER_BASE_URL,model:config.PLANNER_MODEL,timeoutMs:config.MODEL_TIMEOUT,retries:0});const result=await model.generateText({prompt:'Reply with OK only.'});console.log(`Planner ${result.model}: ${result.text.trim()}`)}
console.log(config.MIDSCENE_MODEL_API_KEY?'Midscene qwen3-vl-plus: configured; run pnpm smoke:midscene':'Midscene qwen3-vl-plus: SKIP (not configured)');
