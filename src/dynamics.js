/* Horizontal, ground-supported stop-to-stop model. SI units internally.
 * The optimizer uses integer hundredths of joules and seconds per action. */
(function(root){
'use strict';
const machines={
  rover:{mass:0.30,force:0.65,speed:0.40},
  cargo:{mass:0.70,force:1.00,speed:0.23},
  latch:{mass:0.25,force:0.70,speed:0.48}
};
const ranges={
  mass:[0.01,10],pitch:[0.01,1],force:[0.01,100],speed:[0.01,5],
  grip:[0,1.5],rolling:[0,0.4],accel:[0.01,10],efficiency:[0.05,1],idle:[0,5]
};
function parameters(profile,changes={}){
  if(!Object.hasOwn(machines,profile)||!changes||typeof changes!=='object'||Array.isArray(changes))
    throw Error('Invalid physics parameters.');
  const p={...machines[profile],pitch:0.1,grip:0.5,rolling:0.025,accel:1.75,efficiency:0.72,idle:0.08,...changes};
  for(const key of Object.keys(p)){
    if(!Object.hasOwn(ranges,key))throw Error('Unknown physics parameter '+key);
    const [low,high]=ranges[key];
    if(!Number.isFinite(p[key])||p[key]<low||p[key]>high)
      throw Error(key+' must be in the range '+low+' to '+high+'.');
  }
  return p;
}
function stroke(p,moving,powered){
  const mass=p.mass*moving,weight=mass*9.81;
  const motor=p.force*powered,traction=9.81*p.mass*powered*p.grip;
  const resistance=weight*p.rolling,available=Math.min(motor,traction);
  const acceleration=Math.min(p.accel,(available-resistance)/mass);
  const info={mass,available,resistance,motor,traction,acceleration};
  // Numerical guard for a vanishing drive margin at static equilibrium.
  if(acceleration<=1e-8)return {...info,blocked:true,acceleration:0};
  const peak=Math.min(p.speed,Math.sqrt(p.pitch*acceleration));
  const ramp=peak/acceleration,cruise=Math.max(0,p.pitch/peak-ramp);
  const brakingDistance=0.5*peak*ramp,kinetic=0.5*mass*peak*peak;
  // Positive motor work only. During gentle deceleration the drive may
  // still have to overcome part of rolling resistance. No regeneration.
  const work=kinetic+resistance*(p.pitch-brakingDistance)+
    Math.max(0,resistance*brakingDistance-kinetic);
  return {...info,blocked:false,peak,ramp,cruise,duration:2*ramp+cruise,
    work,batteryWork:work/p.efficiency,pitch:p.pitch};
}
function model(o,failed){
  const p=parameters(o.profile,o.physics);
  return {p,idle:p.idle*o.n,drive:stroke(p,o.n,o.n-Number(failed)),single:stroke(p,1,1)};
}
function action(model,profile,edge){
  const motion=edge?model.single:model.drive;
  if(motion.blocked)return null;
  const steps=edge?edge.steps:1;
  const contacts=edge?edge.attach+edge.detach:0;
  const latch=edge?(edge.attach*profile.attach+edge.detach*profile.detach)/100:0;
  const T=Math.ceil(100*steps*motion.duration)+15*contacts;
  const propulsion=motion.batteryWork*steps,idle=T/100*model.idle;
  const E=Math.ceil(100*(propulsion+idle+latch));
  return {E,T,motion,propulsion,idle,latch};
}
// Distance fraction of a single cell as a function of elapsed SI time.
function position(s,t){
  if(t<=0)return 0;
  if(t>=s.duration)return 1;
  if(t<s.ramp)return 0.5*s.acceleration*t*t/s.pitch;
  if(t<s.ramp+s.cruise)return s.peak*(t-0.5*s.ramp)/s.pitch;
  return 1-0.5*s.acceleration*(s.duration-t)**2/s.pitch;
}
// Elapsed action fraction -> path fraction. Stop at each change of
// direction, release before each primitive and re-latch after it.
function progress(a,f){
  if(!a?.motion)return f;
  if(f<=0||f>=1)return f<=0?0:1;
  let t=f*a.T/100;
  if(a.D)return position(a.motion,t);
  let i=0;
  for(const step of a.trace){
    t-=0.15*step.detach;
    for(let count=step.via===null?1:2;count>0;count--){
      if(t<=a.motion.duration)return (i+position(a.motion,t))/a.steps;
      i++;t-=a.motion.duration;
    }
    t-=0.15*step.attach;
  }
  return 1;
}
const api={parameters,model,action,stroke,position,progress};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Dynamics=api;
})(globalThis);
