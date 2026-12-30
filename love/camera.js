class Camera {
 constructor(){this.x=0;this.y=0;this.k=1;this.free=false;this.ready=false}
 toward(bounds,view,dt,jump){
  const distance=LoveDrive.camera(this,view,bounds,0,dt,Number(!!jump||!this.ready))
  this.ready=true
  return distance
 }
 screen(x,y,v){
  return [LoveDrive.axis(0,v.x,v.w,this.x,this.k,x),LoveDrive.axis(0,v.y,v.h,this.y,this.k,y)]
 }
 world(x,y,v){
  return [LoveDrive.axis(1,v.x,v.w,this.x,this.k,x),LoveDrive.axis(1,v.y,v.h,this.y,this.k,y)]
 }
 zoom(factor,x,y,v){
  LoveDrive.camera(this,v,{x,y,w:0,h:0},1,factor,0)
  this.free=true
 }
}
