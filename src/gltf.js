// glTF 2.0 binary export of a static assembly. Geometry is shared by repeated
// modules. Three.js and glTF both use Y up and linear vertex colors.
function assemblyGLB(units,pitch=.12){
  const document={asset:{version:'2.0',generator:'Morph Lab',extras:{pitchMeters:pitch,conceptModel:true}},
    scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[{name:'Molded shell',
    pbrMetallicRoughness:{metallicFactor:.12,roughnessFactor:.55}}],
    buffers:[],bufferViews:[],accessors:[]};
  const cache=new Map(),chunks=[];
  let offset=0;
  function attribute(attr,position=false){
    const data=attr.array;
    if(!(data instanceof Float32Array)||attr.itemSize!==3)throw Error('Expected float triples');
    const entry={bufferView:document.bufferViews.length,componentType:5126,count:attr.count,type:'VEC3'};
    if(position){
      entry.min=[Infinity,Infinity,Infinity];entry.max=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<data.length;i++){
        entry.min[i%3]=Math.min(entry.min[i%3],data[i]);
        entry.max[i%3]=Math.max(entry.max[i%3],data[i])
      }
    }
    document.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.byteLength,target:34962});
    chunks.push(data);offset+=data.byteLength;
    return document.accessors.push(entry)-1
  }
  for(const {geometry:g,name,point,angle} of units){
    if(!cache.has(g)){
      if(g.index)throw Error('Expected triangle soup');
      const a=g.attributes;
      cache.set(g,document.meshes.length);
      document.meshes.push({primitives:[{attributes:{POSITION:attribute(a.position,true),NORMAL:attribute(a.normal),COLOR_0:attribute(a.color)},material:0}]})
    }
    document.scenes[0].nodes.push(document.nodes.length);
    document.nodes.push({name,mesh:cache.get(g),translation:point.map(v=>v*pitch),
      rotation:[0,Math.sin(-angle/2),0,Math.cos(angle/2)],scale:[pitch,pitch,pitch]})
  }
  document.buffers.push({byteLength:offset});
  const json=new TextEncoder().encode(JSON.stringify(document));
  const length=(json.length+3)&~3,bytes=new Uint8Array(length).fill(32);bytes.set(json);
  const header=new Uint32Array([0x46546c67,2,28+length+offset,length,0x4e4f534a]);
  return new Blob([header,bytes,new Uint32Array([offset,0x004e4942]),...chunks],{type:'model/gltf-binary'})
}
