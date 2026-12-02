const fs=require('node:fs'),vm=require('node:vm');
module.exports=function load(context){
 for(const file of ['dist/activity-core.js','backend/src/tcx.mjs','dist/app.js']){
  const source=fs.readFileSync(file,'utf8').replace(/^import .*?;\n/gm,'').replace(/^export \{.*?\};?\n?/gm,'');vm.runInContext(source,context);
 }
};
