const fs=require('fs'),path=require('path'),modules=path.resolve(__dirname,'../../../node_modules')
process.chdir(__dirname)
const js=require(modules+'/esbuild').buildSync({entryPoints:['viewer/studio.js'],nodePaths:[modules],bundle:true,minify:true,write:false,format:'iife',target:'es2020'}).outputFiles[0].text
let html=fs.readFileSync('viewer/template.html','utf8').replace('_BUNDLE_',()=>js.replace(/<\/script/gi,'<\\/script'))
for(let n of ['Hana','Haru'])html=html.replace('_'+n.toUpperCase()+'_',fs.readFileSync('Models/'+n+' - Neutral face.glb').toString('base64'))
fs.writeFileSync('Face Studio.html',html)