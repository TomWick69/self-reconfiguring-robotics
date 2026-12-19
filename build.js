'use strict';
// Bundle as a single offline document. Use a callback to preserve $ sequences.
const fs=require('node:fs'),read=file=>fs.readFileSync(__dirname+'/src/'+file,'utf8').replace(/\r\n/g,'\n');
const kernel=()=>read('dynamics.js')+'\n'+read('engine.js');
const html=read('lab.html').replace('/*CSS*/',()=>read('style.css'))
  .replace('/*ENGINE*/',kernel).replace('/*APP*/',()=>read('app.js'));
fs.writeFileSync(__dirname+'/Morph Lab.html',html);
const atlas=read('atlas.html').replace('/*ENGINE*/',kernel).replace('/*FAMILIES*/',()=>read('families.js'));
fs.writeFileSync(__dirname+'/Robot Atlas.html',atlas);

