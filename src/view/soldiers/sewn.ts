export const SEWN = `
struct Sewn{float ox,hood,seam,thread,rise;};
float sLine(float d,float w){
  float a=fwidth(d)+1e-6;
  return (1.-smoothstep(max(w-a,0.),w+a,abs(d)))*min(1.,2.5*w/a);
}
float sDash(float u){
  float a=clamp(fwidth(u),.02,.6);
  return 1.-smoothstep(.64-a,.64+a,abs(fract(u)-.5)*2.);
}
Sewn sSewn(vec3 p,vec3 n){
  Sewn s;
  float far=abs(p.x);
  float sleeve=min(min(far-.125,.545-far),(n.y-.3)*.06);
  float yoke=min(p.y-(1.405+.28*max(far-.06,0.)),.2-far);
  float leg=min(min(p.y-.47,.86-p.y),(n.x*sign(p.x)-.62)*.07);
  float d=max(max(sleeve,yoke),leg),h=p.y-1.53;
  float a=fwidth(d)*.7+1e-5,b=fwidth(h)*.7+1e-5;
  s.hood=smoothstep(-b,b,h);
  float coat=1.-s.hood;
  s.ox=smoothstep(-a,a,d)*coat;
  float u=(far*.9+p.y*.62+p.z*.7)*240.;
  float around=atan(p.x,p.z)*21.,over=atan(p.z+.01,p.y-1.66)*24.;
  float crown=s.hood*smoothstep(.01,.03,h)*step(p.z,h>.13?.07:-.03);
  float back=coat*step(n.z,-.2)*step(.95,p.y)*step(far,.05);
  s.seam=max(sLine(d,.0011)*coat,max(sLine(h-.001,.0015),sLine(p.x,.001)*max(crown,back)));
  s.thread=max(max(sLine(d-.0052,.0007),sLine(d-.0092,.0007))*coat*sDash(u),sLine(h-.0145,.0007)*sDash(around));
  s.thread=max(s.thread,sLine(far-.0062,.0007)*max(crown*sDash(over),back*sDash(p.y*190.)));
  if(far>.72){
    float mid=mix(1.403,1.4145,smoothstep(.8,.86,far)),back=step(.35,n.y)*step(.768,far)*step(far,.832);
    float dart=min(min(abs(p.z+.078),abs(p.z+.05)),abs(p.z+.023));
    float cuff=abs(far-.742)-.008,side=abs(p.y-mid);
    s.seam=max(max(sLine(dart,.0009)*back,sLine(cuff,.0008)),sLine(side,.0008)*step(.775,far));
    s.thread=max(max(sLine(dart-.0031,.0006)*back*sDash(far*260.),sLine(cuff+.0032,.0006)*sDash((p.y+p.z)*230.)),sLine(side-.0032,.0006)*step(.775,far)*sDash((far+p.z)*230.));
    s.rise=.0011*(1.-smoothstep(.0005,.0045,dart))*back+.0009*(1.-smoothstep(-.0008,.0008,cuff))-.0009*s.seam+.0004*s.thread;
    return s;
  }
  float edge=min(min(abs(d-.003)+s.hood,abs(h-.008)),far+1.-max(crown,back));
  float pucker=sNoise(vec3(u*.3+around*.3,over*.3,edge*60.))*exp(-edge/.011);
  s.rise=.0009*smoothstep(-.0014-a,.0014+a,d)*coat+.0008*s.hood*(1.-smoothstep(.0165,.0195,h))
    -.0008*s.seam+.0005*s.thread+.0011*pucker;
  return s;
}`
