/** Web art direction for clear-air scattering; no weather or cloud placement.
 * Shared by the sky background and the aerial perspective on cloud volumes.
 * This is a small analytic approximation, not a spectral atmosphere solver.
 */
export const ATMOSPHERE_SKY_GLSL = `
// Twilight and night (style.twilight, style.skySun). A material that never binds them reads zeros and keeps the day.
uniform vec3 uSkySun;uniform vec4 uTwilight;
vec3 twilightSky(vec3 ray, vec3 sun, float night) {
  float h=max(0.,ray.y);
  float toward=dot(normalize(ray.xz+vec2(.00001)),normalize(sun.xz+vec2(.00001)))*.5+.5,away=1.-toward;
  // Blue hour (.35): the deep cobalt overhead; twilight (.6): indigo; night (1): a moonlit navy, never black.
  vec3 zenith=night<.5?mix(vec3(.050,.095,.26),vec3(.020,.034,.11),night/.5):mix(vec3(.020,.034,.11),vec3(.0045,.0085,.024),(night-.5)/.5);
  vec3 horizon=mix(mix(vec3(.17,.17,.31),vec3(.05,.055,.12),smoothstep(.3,.65,night)),vec3(.012,.019,.038),smoothstep(.65,1.,night));
  vec3 col=mix(zenith,horizon,exp(-h*3.2));
  float glow=1.-smoothstep(.2,.95,night);
  // The afterglow: amber at the sunward horizon, rose above it, gone overhead.
  col+=vec3(.80,.30,.08)*glow*glow*pow(toward,4.)*exp(-h*mix(10.,22.,night));
  col+=vec3(.26,.10,.16)*glow*pow(toward,2.)*exp(-h*4.)*.6;
  // The Belt of Venus over the Earth's shadow, opposite the sun: a pink band on a darker blue one.
  float belt=exp(-pow((h-mix(.10,.05,night))/.06,2.))*away*away*glow;
  col+=vec3(.24,.11,.15)*belt*(1.-smoothstep(.35,.6,night)*.7);
  col*=1.-.35*away*exp(-h*22.)*glow;
  return col;
}
vec3 clearSky(vec3 ray, vec3 sun, float warmth, float altitude) {
  if(uTwilight.x>0.)return twilightSky(ray,uSkySun,uTwilight.x);
  float height=max(0.,ray.y),day=smoothstep(.05,.72,sun.y);
  float high=1.-exp(-max(0.,altitude)/6500.);
  vec3 zenith=mix(vec3(.075,.13,.28),vec3(.055,.24,.51),day);
  zenith*=1.-high*.30;
  vec3 horizon=mix(vec3(.52,.43,.42),vec3(.48,.67,.74),day);
  float haze=exp(-height*4.5);
  vec3 col=mix(zenith,horizon,haze);
  float forward=max(0.,dot(ray,sun));
  col+=mix(vec3(.20,.20,.14),vec3(.48,.20,.055),warmth)
    *pow(forward,8.)*(.35+.65*haze);
  // A warm sunward horizon and a cooler opposite one share one solar bearing.
  float bearing=dot(normalize(ray.xz+vec2(.00001)),normalize(sun.xz));
  col+=vec3(.16,.045,.015)*warmth*max(0.,bearing)*haze;
  return col;
}
`;
