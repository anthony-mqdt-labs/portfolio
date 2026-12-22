/** One linear-light wood response for full meshes and retained card wood.
 * Surface detail is measured in object metres, so assets without UVs work too.
 * Derivative filtering removes subpixel bark stripes before they can shimmer.
 */
export const TREE_WOOD_GLSL=`
uniform float uTreeBarkKind,uTreeBarkFlutes;
float barkNoise(vec2 p){
 vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 vec3 q=fract(vec3(cell.xyx)*.1031);q+=dot(q,q.yzx+33.33);
 float a=fract((q.x+q.y)*q.z);
 q=fract(vec3((cell+vec2(1.,0.)).xyx)*.1031);q+=dot(q,q.yzx+33.33);float b=fract((q.x+q.y)*q.z);
 q=fract(vec3((cell+vec2(0.,1.)).xyx)*.1031);q+=dot(q,q.yzx+33.33);float c=fract((q.x+q.y)*q.z);
 q=fract(vec3((cell+1.).xyx)*.1031);q+=dot(q,q.yzx+33.33);float d=fract((q.x+q.y)*q.z);
 return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
// Bark kinds (uTreeBarkKind): 0 silver fir, smooth grey with lenticels; 1 redwood, fibrous ridges between deep furrows
// that fork and rejoin; 2 pine, plates parted by dark fissures; 3 colour only, for callers that draw their own pattern.
// The pattern is laid out on the trunk's own flutes (barkGroove), so furrows and fissures sit in the mesh's concave
// creases and ridges ride its crests. Around the trunk it counts grooves, not metres, so it wraps with no seam; up the
// trunk it is in metres. Every detail fades to its mean once a pixel covers it, so it cannot shimmer, and the finest
// layer is only evaluated where it can be seen: it fades in smoothly as the camera comes within a few metres.
vec2 barkHash2(vec2 c){vec3 q=fract(vec3(c.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
// Gradient noise in [0,1], periodic in x with period cells: contours run smoothly where value noise turns corners.
float barkGrad(vec2 p,float period){
 vec2 c=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 #define BG(o) dot(barkHash2(vec2(mod(c.x+o.x,period),c.y+o.y))*2.-1.,f-o)
 float v=mix(mix(BG(vec2(0,0)),BG(vec2(1,0)),u.x),mix(BG(vec2(0,1)),BG(vec2(1,1)),u.x),u.y);
 #undef BG
 return clamp(v*1.3+.5,0.,1.);
}
// Distance in metres to n's mid contour, from the pixel's own footprint: a furrow keeps its width wherever noise flattens.
float barkLine(float n,float footprint,float width){return smoothstep(.0,width,abs(n-.5)*footprint/max(fwidth(n),1e-5));}
float barkFade(float footprint,float wavelength){return 1.-smoothstep(.12*wavelength,.45*wavelength,footprint);}
// Distance to the nearest plate edge (F2-F1 of a jittered grid, periodic in x) and the plate's own random value.
vec2 barkPlates(vec2 p,float period){
 vec2 cell=floor(p),f=fract(p);float d1=8.,d2=8.,id=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 o=vec2(i,j),h=barkHash2(vec2(mod(cell.x+o.x,period),cell.y+o.y)),r=o+.15+.7*h-f;float d=dot(r,r);
  if(d<d1){d2=d1;d1=d;id=h.x;}else if(d<d2)d2=d;
 }
 return vec2(sqrt(d2)-sqrt(d1),id);
}
// Cells on a unit grid (periodic in x), picked in grid units so they keep the grid's shape however it is stretched,
// then the distance to the nearest boundary measured in metres (metric: metres per grid unit). jitter: each centre's
// x range within its cell. Returns that distance and the cell's own random value.
vec2 barkCells(vec2 q,float period,vec2 jitter,vec2 metric){
 vec2 cell=floor(q),f=fract(q),a=vec2(0.),b=vec2(0.);float d1=1e6,d2=1e6,id=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 o=vec2(i,j),h=barkHash2(vec2(mod(cell.x+o.x,period),cell.y+o.y)),c=o+vec2(jitter.x+jitter.y*h.x,h.y);
  float d=dot(c-f,c-f);
  if(d<d1){d2=d1;b=a;d1=d;a=c;id=h.y;}else if(d<d2){d2=d;b=c;}
 }
 vec2 n=b-a;
 return vec2(abs(dot(f-(a+b)*.5,n))/max(length(n/metric),1e-6),id);
}
// Where the mesh puts its concave creases. Returns the groove coordinate g (a crease at every integer), with the grooves
// per turn in count, how strongly the mesh shows its flutes here in lock, how far onto a buttress lobe in lobe, and
// the angle as turns.
// Forest trees (shared/geometry/redwood/build_assortment.py): 48 vertices a ring at radius (1+.065 sin(24a+.09y)), so
// alternate columns stand out and in, swapping wherever sin(.09y) crosses zero; six buttress ribs stretch x by
// (1+.55 exp(-y/4) max(0,cos 6a)^4), so the angle is solved back through the stretch. Village giant
// (shared/geometry/arboreal/build_village_tree.py): 26 grooves cut where 26 theta+.7 sin(.17y) is a whole turn.
float barkGroove(vec3 p,out float turn,out float count,out float lock,out float lobe){
 if(uTreeBarkFlutes>.5){
  float th=atan(p.x,p.z);
  turn=atan(p.z,p.x)*.159155+.5;count=26.;lock=1.;
  lobe=pow(max(0.,cos(6.*th)),3.)*pow(max(0.,1.-max(p.y,0.)/9.),2.);
  return (26.*th+.7*sin(.17*p.y))*.159155;
 }
 float a=atan(p.z,p.x),e=.55*exp(-max(p.y,0.)*.25),b=1.+e*pow(max(0.,cos(6.*a)),4.);
 a=atan(p.z*b,p.x);b=1.+e*pow(max(0.,cos(6.*a)),4.);a=atan(p.z*b,p.x);
 float s=sin(.09*p.y);
 turn=a*.159155+.5;count=24.;lock=smoothstep(.08,.4,abs(s));lobe=(b-1.)/.55;
 return 24.*turn+.5*smoothstep(-.12,.12,s);
}
// A line of half-width w metres at distance d metres, widened by the footprint so it never breaks into dashes.
float barkCut(float d,float w,float footprint){return smoothstep(.0,w+1.5*footprint,d);}
// The near layer's surface slope, in screen space, for treeReliefNormal. Its relief is too fine for screen derivatives,
// which are constant over each 2x2 block of pixels and turn sharp steps into dashes, so treeWoodAlbedo measures it by
// finite differences on the pattern itself, only where it can be seen.
vec2 treeBarkMicro=vec2(0.);
// Near layer heights in metres. q.x runs around the trunk in the caller's units (periodic over count of them), q.y is
// metres up. Redwood: fibre bundles parted by fine weaving grooves. Pine: overlapping scales, each a step above or below
// its neighbour (x: height, y: distance to the scale's edge, z: the scale's own value). Fir: lenticel rims and wrinkles.
// Fibre strands n to a furrow, each rounded across and varying along its length; where its value falls the strand thins
// to a gap, so bundles part and fray. Not contour lines: contours of stretched noise are the figure of sawn wood.
float barkStrands(vec2 q,float count,float n,float len){
 float sx=q.x*n+(barkNoise(vec2(q.x*n*.31,q.y/(len*1.7)))-.5)*.9,id=mod(floor(sx),count*n),sf=fract(sx);
 float v=barkNoise(vec2(id*7.13,q.y/len))*.7+barkNoise(vec2(id*3.71+40.,q.y/(len*.3)))*.3;
 return (1.-pow(2.*sf-1.,2.))*smoothstep(.15,.6,v)*(.6+.4*v);
}
float barkMicroRedwood(vec2 q,float count,vec3 n,vec3 fade){
 return .005*fade.x*barkStrands(q,count,n.x,.22)+.0025*fade.y*barkStrands(q+vec2(.0071,0.),count,n.y,.08)+.0009*fade.z*barkStrands(q+vec2(.0013,0.),count,n.z,.03);
}
vec3 barkMicroPine(vec2 q,float count,float id){
 vec2 w=vec2(q.x*5.,q.y*11.);w+=(vec2(barkGrad(w*.7+5.,count*3.5),barkGrad(w*.7+17.,count*3.5))-.5)*1.1;
 vec2 fl=barkPlates(w+id*31.,count*5.);
 float grit=barkGrad(vec2(q.x*40.,q.y*110.)+fl.y*9.,count*40.)*.6+barkGrad(vec2(q.x*110.,q.y*260.),count*110.)*.4;
 return vec3(.009*fl.y+.0025*smoothstep(.0,.18,fl.x)+.0022*grit,fl);
}
float barkMicroFir(vec2 q,float count){
 vec2 cq=vec2(q.x*8.,q.y/.035);cq.x+=barkHash2(vec2(floor(cq.y),5.)).x*3.;
 vec2 c=floor(cq),h=barkHash2(vec2(mod(c.x,count*8.),c.y));
 float e=length((fract(cq)-.5-(h-.5)*vec2(.4,.6))/(vec2(.12+.26*h.y,.05)*mix(.6,1.3,fract(h.x*7.))));
 vec2 bq=vec2(q.x*3.,q.y/.09),bc=floor(bq),bh=barkHash2(vec2(mod(bc.x,count*3.),bc.y+50.));
 float blister=step(.8,bh.x)*(1.-smoothstep(.0,.3,length(fract(bq)-.5-(bh-.5)*.3)));
 return step(.8,h.x)*(.0009*(smoothstep(.85,1.15,e)-smoothstep(1.2,1.7,e))-.0012*(1.-smoothstep(.5,1.,e)))+.0005*barkGrad(vec2(q.x*30.,q.y*150.),count*30.)
  +.004*blister*blister+.0007*barkGrad(vec2(q.x*90.,q.y*700.),count*90.);
}
vec3 treeWoodAlbedo(vec3 albedo,vec3 p,out float relief){
 float footprint=max(length(dFdx(p)),length(dFdy(p))),luminance=dot(albedo,vec3(.2126,.7152,.0722)),y=p.y;
 treeBarkMicro=vec2(0.);
 if(uTreeBarkKind>2.5){relief=0.;return mix(albedo,luminance*vec3(1.16,1.04,.93),.06)*1.08;}
 float turn,count,lock,lobe,g=barkGroove(p,turn,count,lock,lobe);
 // Screen derivatives of the pattern coordinates, taken here in uniform control flow; g jumps a whole count at the seam.
 vec2 dg=vec2(dFdx(g),dFdy(g)),dy=vec2(dFdx(y),dFdy(y));dg-=count*floor(dg/count+.5);
 // Metres per groove here, measured on the surface, for widths and fades.
 float groove=6.28318*max(.12,length(p.xz))/count;
 vec3 wood;
 if(uTreeBarkKind>1.5){
  // Pine: irregular plates, mostly one flute wide, so their long fissures tend to follow the creases without
  // being ruled along them; a plate may bridge a crease. Distances are in metres, so plates keep their proportion.
  float gw=g+(barkGrad(vec2(g*.5,y*.3),count*.5)-.5)*mix(.5,.15,lock);
  vec2 q=vec2(gw,y/.8);
  q+=(vec2(barkGrad(q*vec2(1.,1.6)+3.,count),barkGrad(q*vec2(1.,1.6)+11.,count))-.5)*vec2(.14,.22);
  vec2 pc=barkCells(q,count,vec2(.18,.64),vec2(groove,.8));
  float edge=pc.x,id=pc.y;
  float fade=barkFade(footprint,min(groove,.8));
  float wf=.008+.016*barkGrad(vec2(gw*3.,y*1.5),count*3.);
  float plateMask=mix(.82,barkCut(edge-wf*.35,wf,footprint),fade);
  float dome=mix(.6,smoothstep(.0,.08,edge),fade);
  float plate=mix(.5,id,fade);
  plateMask*=1.-.25*lock*(1.-smoothstep(.0,.12,min(fract(g),1.-fract(g))))*fade;
  // Mid scale: flaky grain inside each plate.
  float grain=mix(.5,barkGrad(vec2(gw*12.,y*7.)+id*13.,count*12.),barkFade(footprint,groove/12.));
  // Near: overlapping scales, like a jigsaw; some of their edges show as dark lines, every edge as a step in the light.
  float flakeEdge=1.,flakeTone=.5,flakeScale=min(groove/5.,1./16.);
  if(footprint<.45*flakeScale){
   vec2 q=vec2(gw,y),su=vec2(.5*footprint/groove,0.),sy=vec2(0.,.5*footprint);
   vec3 m0=barkMicroPine(q,count,id);
   float nf=barkFade(footprint,flakeScale);
   flakeEdge=mix(1.,mix(1.,barkCut(m0.y*flakeScale-.002,.003,footprint),smoothstep(.4,.58,barkGrad(vec2(gw*3.,y*7.),count*3.))),nf);
   flakeTone=mix(.5,m0.z,nf);
   vec2 slope=vec2(barkMicroPine(q+su,count,id).x-m0.x,barkMicroPine(q+sy,count,id).x-m0.x)/vec2(su.x,sy.y);
   treeBarkMicro=nf*plateMask*vec2(slope.x*dg.x+slope.y*dy.x,slope.x*dg.y+slope.y*dy.y);
  }
  float h=plateMask*(.7+.3*dome);
  vec3 face=luminance*vec3(2.35,1.08,.5)*mix(.82,1.12,plate)*mix(.9,1.1,grain);
  face=mix(face,luminance*vec3(1.55,1.12,.86),smoothstep(.6,.95,plate)*.45);
  face=mix(face,luminance*vec3(2.6,1.35,.74),smoothstep(.6,.9,flakeTone)*.3);
  face=mix(face,luminance*vec3(1.5,1.2,1.),smoothstep(.15,0.,flakeTone)*.3);
  face*=mix(.8,1.,flakeEdge)*mix(.8,1.15,flakeTone)*mix(.8,1.,dome);
  wood=mix(luminance*vec3(.16,.12,.1),face,plateMask);
  relief=h*.045+grain*.004;
 }else if(uTreeBarkKind>.5){
  // Redwood: ridges are long lens-shaped cells, a third of a flute wide and a few metres tall, with furrows along their
  // boundaries, so ridges fork and rejoin by construction. Three to a flute, so one ridge rides each crest and
  // boundaries gather in the creases, where a furrow runs deeper. Inside the ridges, fibre bundles a few centimetres
  // across part along dark seams; inside those, strands. Distances are in metres.
  float spacing=groove/3.,len=2.4;
  vec2 q=vec2(g*3.,y/len);
  q.x+=(barkGrad(vec2(g*2.,y*.3),count*2.)-.5)*.45+(barkGrad(vec2(g*8.,y*1.1),count*8.)-.5)*.18;
  vec2 rc=barkCells(q,count*3.,vec2(.28,.44),vec2(spacing,len));
  float cid=rc.y;
  float edge=rc.x,k=q.x,fk=fract(k);
  float creaseNear=1.-2.*min(fract(g),1.-fract(g));
  float crease=lock*smoothstep(.75,.95,creaseNear);
  float fade=barkFade(footprint,spacing);
  float w=mix(.14,.34,barkGrad(vec2(g*4.+3.,y*.2+7.),count*4.))*spacing*(1.+.6*crease);
  float furrow=mix(.72,pow(barkCut(edge,w,footprint),.6),fade);
  float dome=mix(.7,smoothstep(.0,spacing*.4,edge),fade);
  float depth=mix(.75,1.4,crease);
  float strand=mix(.5,cid,fade);
  float fibre=mix(.5,barkGrad(vec2(k*7.,y*1.3),count*21.),barkFade(footprint,spacing/7.));
  vec2 bc=barkCells(vec2(k*7.,y/.6)+fibre*.3,count*21.,vec2(.2,.6),vec2(spacing/7.,.6));
  float bundle=mix(1.,barkCut(bc.x-.0015,.004,footprint),barkFade(footprint,spacing/7.)*smoothstep(.3,.8,furrow));
  float bundleTone=mix(.5,bc.y,barkFade(footprint,spacing/7.));
  // Near: raised peeling strips, paler where fresh bark shows; then fibre bundles parted by fine weaving grooves.
  float st=barkGrad(vec2(k*2.+fibre*.4,y*.3+9.),count*6.),onRidge=smoothstep(.45,.85,furrow);
  float stripFade=barkFade(footprint,spacing*.5)*onRidge,strip=smoothstep(.58,.61,st)*stripFade,lift=smoothstep(.5,.66,st)*stripFade;
  float micro=.5;
  // Strand counts per furrow are fixed, so strands never jump in number up the trunk; on a giant's base they are about
  // 12, 4 and 1.5 mm wide and narrow as the trunk tapers.
  if(footprint<.45*spacing/28.){
   vec3 n=vec3(28.,80.,220.),fd=vec3(barkFade(footprint,spacing/28.),barkFade(footprint,spacing/80.),barkFade(footprint,spacing/220.));
   vec2 q=vec2(k,y),su=vec2(.5*footprint/spacing,0.),sy=vec2(0.,.5*footprint);
   float m0=barkMicroRedwood(q,count*3.,n,fd),nf=barkFade(footprint,spacing/28.);
   vec2 slope=vec2(barkMicroRedwood(q+su,count*3.,n,fd)-m0,barkMicroRedwood(q+sy,count*3.,n,fd)-m0)/vec2(su.x,sy.y);
   treeBarkMicro=nf*mix(.35,1.,onRidge)*vec2(slope.x*dg.x*3.+slope.y*dy.x,slope.x*dg.y*3.+slope.y*dy.y);
   micro=mix(.5,m0/.0084,nf);
  }
  float h=furrow*(.75+.25*dome)*mix(.82,1.,bundle);
  // Furrow floors deep iron-red, flanks and crests glowing cinnamon from the wood's own hue; only a breath of grey on the
  // crests, a little more on slimmer trunks. Greying them more is what took the redwood's warmth away (round 2, r25).
  float grey=mix(.15,.28,smoothstep(3.5,1.2,length(p.xz)));
  vec3 floorCol=albedo*vec3(.54,.38,.3),faceCol=albedo*vec3(1.62,1.55,1.5),top=mix(albedo*vec3(2.,2.05,2.1),luminance*vec3(1.9,1.6,1.35),grey);
  wood=mix(floorCol,faceCol,smoothstep(.0,.7,furrow)*mix(.75,1.,dome));
  wood=mix(wood,top,smoothstep(.4,1.,dome)*furrow*mix(.4,1.,strand));
  wood*=mix(.92,1.06,fibre)*mix(.45,1.25,micro)*mix(.4,1.,bundle)*mix(.88,1.1,bundleTone);
  wood=mix(wood,albedo*vec3(2.35,2.25,2.15),strip*.5);
  // Faded detail must keep the brightness it averaged to, or the trunk pales as it recedes and jumps at the impostor.
  // Measured with client/web/tools/measure-bark-fade.cjs; measure again whenever the redwood pattern or colours change.
  float bundleFade=barkFade(footprint,spacing/7.);
  wood*=mix(.78,1.,bundleFade*bundleFade)*mix(vec3(.88,.92,1.),vec3(1.),fade);
  // Middle distance: once single furrows are too fine to draw, their clusters remain as long light and dark streaks
  // about half a flute wide, so a trunk across the valley floor still reads as furrowed. It fades in as the furrows fade out.
  if(fade<1.){
   float streak=barkGrad(vec2(g*2.,y*.2+5.),count*2.)*.5+barkGrad(vec2(g*4.,y*.45+9.),count*4.)*.5;
   wood*=mix(vec3(1.),mix(vec3(.5,.45,.42),vec3(1.5,1.52,1.55),smoothstep(.3,.7,streak)),(1.-fade)*barkFade(footprint,groove));
  }
  relief=h*min(.12,spacing*.35)*depth+fibre*.003+lift*.008+bundle*.006;
 }else{
  // Silver fir: smooth grey; faint cracks follow the creases low down; short lenticels with a raised rim; crusts of lichen.
  float low=1.-smoothstep(.3,3.,y);
  float crack=1.;
  float fibre=mix(.5,barkGrad(vec2(g*.8,y*3.),count*.8)*.7+barkGrad(vec2(g*3.,y*11.),count*3.)*.3,barkFade(footprint,groove/3.));
  float lent=0.,cell=groove/8.;
  float cr=barkGrad(vec2(g*4.,y*9.),count*4.)+.06*barkGrad(vec2(g*24.,y*50.),count*24.)-.03;
  float crust=smoothstep(-6.,2.,(cr-.7)/max(fwidth(cr),1e-5))*barkFade(footprint,groove/4.)*(1.-low*.5);
  if(footprint<.45*cell){
   vec2 q=vec2(g*8.,y/.035);q.x+=barkHash2(vec2(floor(q.y),5.)).x*3.;
   vec2 c=floor(q),h=barkHash2(vec2(mod(c.x,count*8.),c.y));
   float e=length((fract(q)-.5-(h-.5)*vec2(.4,.6))/(vec2(.12+.26*h.y,.05)*mix(.6,1.3,fract(h.x*7.)))),nf=barkFade(footprint,cell);
   lent=(1.-smoothstep(.5,1.,e))*barkFade(footprint,cell*.45)*step(.8,h.x);
   crust*=mix(.7,1.,barkGrad(vec2(g*40.,y*60.),count*40.));
   fibre=mix(fibre,fibre*.8+.2*barkGrad(vec2(g*30.,y*140.),count*30.),barkFade(footprint,groove/30.));
   vec2 m=vec2(g,y),su=vec2(.5*footprint/groove,0.),sy=vec2(0.,.5*footprint);
   float m0=barkMicroFir(m,count);
   vec2 slope=vec2(barkMicroFir(m+su,count)-m0,barkMicroFir(m+sy,count)-m0)/vec2(su.x,sy.y);
   treeBarkMicro=nf*vec2(slope.x*dg.x+slope.y*dy.x,slope.x*dg.y+slope.y*dy.y);
  }
  // Mottled: paler and darker patches a hand or two across, then fine speckle, as smooth fir bark shows close to.
  float mottle=mix(.5,barkGrad(vec2(g*12.,y*6.),count*12.),barkFade(footprint,groove/12.));
  float speck=mix(.5,barkGrad(vec2(g*160.,y*220.),count*160.),barkFade(footprint,groove/160.));
  vec3 grey=luminance*vec3(.98,1.,1.08)*1.75*mix(.92,1.06,fibre)*mix(.84,1.12,mottle)*mix(.9,1.08,speck);
  wood=grey*crack*mix(1.,.45,lent);
  wood=mix(wood,luminance*vec3(1.75,1.85,1.6),crust*.7);
  relief=fibre*.002+crust*.0008;
  // keep the far mean where the lenticels used to average out
  wood*=mix(.985,1.,barkFade(footprint,cell));
 }
 // Buttress crotches stay damp and dark; broad weathering a few metres across; lichen.
 wood*=1.-.22*(1.-smoothstep(.0,.35,lobe))*exp(-max(y,0.)*.35);
 wood*=mix(.82,1.1,barkGrad(vec2(turn*7.,y*.11+3.),7.));
 float lichen=smoothstep(.68,.84,barkGrad(vec2(turn*16.,y*1.3),16.))*mix(.28,.1,step(.5,uTreeBarkKind));
 return mix(wood,luminance*vec3(.92,1.04,.78),lichen);
}
vec3 treeReliefNormal(vec3 N,vec3 world,float relief){
 vec3 dx=dFdx(world),dy=dFdy(world),r1=cross(dy,N),r2=cross(N,dx);
 float det=dot(dx,r1);
 // Slopes are capped near 60 degrees: where two surfaces meet inside a 2x2 block, the relief jumps and would spike.
 vec2 slope=clamp(vec2(dFdx(relief),dFdy(relief))+treeBarkMicro,-1.7*vec2(length(dx),length(dy)),1.7*vec2(length(dx),length(dy)));
 return normalize(abs(det)*N-sign(det)*(slope.x*r1+slope.y*r2));
}
vec3 treeWoodLight(vec3 albedo,vec3 p,vec3 world,vec3 N,vec3 L,vec3 sunTint,vec3 skyTint,vec3 groundTint,float visibility,float ao){
 float relief;vec3 wood=treeWoodAlbedo(albedo,p,relief);N=treeReliefNormal(N,world,relief);
 // The ground tint is relative to olive summer ground, so white snow comes back 1.9 times bluer than it is red and grey
 // fir bark turned violet. Summer's blue never exceeds its green, so this cap acts in winter only.
 if(uTreeBarkKind<.5)groundTint.b=min(groundTint.b,groundTint.g);
 vec3 fill=mix(groundTint,skyTint,N.y*.5+.5);
 // Separate occluded direct sun from diffuse fill. No wrap-light on wood.
 return wood*(fill*vec3(.34,.40,.42)*ao+sunTint*max(0.,dot(N,L))*.9*visibility);
}
`;
