import * as T from 'three';
import { faceInk } from './face';
import type { Twin } from '../twins';

export const swatches = {
  hair: ['#ecad59', '#855143', '#db8b8f', '#52617d'],
  eyes: ['#b5884a', '#56b4d7', '#9db24e', '#ac7fda'],
  coat: ['#204057', '#436859', '#874456', '#564c86'],
  trim: ['#da5d32', '#26abc0', '#e98e34', '#a874d7'],
};
export const names = {
  hair: ['Honey', 'Chestnut', 'Rose', 'Midnight'],
  eyes: ['Natural', 'Lagoon', 'Fern', 'Amethyst'],
  coat: ['Original', 'Pine', 'Mulberry', 'Iris'],
  trim: ['Original', 'Lake', 'Marigold', 'Orchid'],
};
export type Look = Record<keyof typeof swatches, number>;
export type Family = {
  hair: number;
  eyes: number;
  Hana: { coat: number; trim: number; charm: number };
  Haru: { coat: number; trim: number; charm: number };
};
export const freshFamily = (): Family => ({
  hair: 0,
  eyes: 0,
  Hana: { coat: 0, trim: 0, charm: 0 },
  Haru: { coat: 0, trim: 0, charm: 0 },
});
export function readFamily(): Family {
  const family = freshFamily();
  const index = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0);
  try {
    const value = JSON.parse(localStorage.getItem('nestlings-family') || '{}');
    family.hair = index(value.hair);
    family.eyes = index(value.eyes);
    for (const name of ['Hana', 'Haru'] as const)
      family[name] = {
        coat: index(value[name]?.coat),
        trim: index(value[name]?.trim),
        charm: index(value[name]?.charm),
      };
  } catch {}
  return family;
}
export function outfit(f: Family, t: Twin): Look {
  return { hair: f.hair, eyes: f.eyes, ...f[t] };
}

// Material coordinates live on the original mesh and follow skinning and morphs.
export function twinPaint() {
  const expression = { value: new T.Vector4(0.34, 0, 0, 0) },
    eyes = { value: new T.Vector4(0, 0, 0, 0) },
    dyes = { value: Array.from({ length: 4 }, () => new T.Vector3()) };
  function update(look: Look) {
    (['hair', 'eyes', 'coat', 'trim'] as const).forEach((key, i) => {
      const color = new T.Color(swatches[key][look[key]]);
      dyes.value[i].set(color.r, color.g, color.b).multiplyScalar(Number(look[key] !== 0));
    });
  }
  function apply(m: T.MeshStandardMaterial, twin: Twin) {
    if (m.map) m.map.anisotropy = 8;
    m.roughness = 0.78;
    m.metalness = 0;
    m.envMapIntensity = 0.37;
    m.customProgramCacheKey = () => 'portrait-m03-' + twin;
    m.onBeforeCompile = (shader) => {
      shader.defines = { ...shader.defines, SWALLOWTAIL: twin === 'Hana' ? 1 : 0 };
      shader.uniforms.dyes = dyes;
      shader.uniforms.expression = expression;
      shader.uniforms.eyes = eyes;
      shader.vertexShader =
        `
        attribute vec3 _paint;
        varying vec3 bindPoint;
        varying vec3 zones;
      ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        bindPoint = position;
        zones = _paint;
      `,
        );
      shader.fragmentShader =
        `
        varying vec3 bindPoint;
        varying vec3 zones;
        uniform vec3 dyes[4];
        ${faceInk}
        vec3 pigment(vec3 base,vec3 hue,float mask,float gain){
          if(dot(hue,hue)<.0001)return base;
          float value=dot(base,vec3(.36,.47,.17));
          vec3 tint=hue*value*gain+vec3(pow(value,3.)*.23);
          return mix(base,tint,clamp(mask,0.,1.));
        }
      ` +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
        #include <map_fragment>
        vec3 p=bindPoint;
        vec3 b=diffuseColor.rgb;
        float aa=clamp(.45*length(fwidth(p.xy))*1000.,.24,3.2);
        float face=smoothstep(.12,.58,zones.x);
        float gold=1.-smoothstep(.37,.59,b.b/max(.001,b.g));
        #if SWALLOWTAIL
          float ribbon=smoothstep(.094,.119,p.x)*(1.-smoothstep(-.084,-.067,p.z))*(1.-smoothstep(1.465,1.515,p.y));
          float fringe=gold*smoothstep(1.303,1.361,p.y);
        #else
          float ribbon=0.;
          float fringe=gold*smoothstep(1.427,1.491,p.y);
        #endif
        #if SWALLOWTAIL
          float forehead=smoothstep(1.489,1.528,p.y);
          float outside=smoothstep(.068,.087,abs(p.x+.006));
          float neck=smoothstep(1.292,1.332,p.y);
          float ear=0.;
          float overEye=smoothstep(.081,.086,p.z)*smoothstep(1.46,1.48,p.y);
        #else
          float forehead=smoothstep(1.583,1.61,p.y);
          float outside=smoothstep(.065,.091,abs(p.x+.003));
          float neck=smoothstep(1.442,1.484,p.y);
          float ear=(1.-smoothstep(.02,.033,abs(p.y-1.505)))*(1.-smoothstep(.021,.043,abs(p.z-.008)))*smoothstep(.059,.083,abs(p.x));
          float overEye=smoothstep(.079,.09,p.z)*smoothstep(1.537,1.555,p.y);
        #endif
        // Exclude swept-over bangs from the forehead mask even where the scalp
        // and skin are fused. Amber irises and the blonde colour share pigments.
        float strand=max(outside,max(overEye,forehead));
        face*=1.-strand;
        float hair=neck*max(smoothstep(.06,.7,zones.y),strand)*(1.-face);
        hair=max(hair,fringe*(1.-face))*(1.-ribbon)*(1.-ear);
        #if !SWALLOWTAIL
          hair*=max(gold,max(forehead,overEye));
          hair*=1.-(1.-gold)*(1.-smoothstep(.058,.08,abs(p.x)))*(1.-smoothstep(1.594,1.612,p.y))*(1.-smoothstep(.083,.098,p.z))*smoothstep(.042,.066,p.z);
          hair=max(hair,fringe*smoothstep(.083,.118,abs(p.x))*(1.-ear));
        #else
          hair=max(hair,gold*smoothstep(.044,.058,abs(p.x))*smoothstep(1.302,1.333,p.y)*(1.-smoothstep(-.04,.015,p.z))*(1.-ribbon));
        #endif
        float clothZone=smoothstep(.48,.65,p.y)*(1.-smoothstep(1.325,1.413,p.y));
        clothZone*=1.-smoothstep(.226,.263,abs(p.x))*(1.-smoothstep(.93,1.06,p.y));
        float blue=clothZone*smoothstep(.002,.02,b.b-b.r)*smoothstep(.0001,.014,b.b-b.g*.83);
        #if !SWALLOWTAIL
          blue*=smoothstep(.93,.979,p.y);
        #endif
        float orange=max(clothZone,ribbon)*smoothstep(.18,.39,b.r)*(1.-smoothstep(.24,.44,b.g/max(b.r,.001)));
        b=pigment(b,dyes[0],hair,2.15);
        b=pigment(b,dyes[2],blue,7.);
        b=pigment(b,dyes[3],orange,2.9);
        if(face>.001) b=mix(b,portraitInk(b,p*1000.,aa),face);
        diffuseColor.rgb=b;
      `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.49,hair);
        roughnessFactor=mix(roughnessFactor,1.,face);
      `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
        vec3 V=normalize(vViewPosition);
        float ndv=clamp(dot(V,normal),0.,1.);
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        float sheen=smoothstep(.43,.93,1.-ndv)*max(0.,.7*N.y-.44*N.x+.34);
        vec3 paintLight=outgoingLight/max(diffuseColor.rgb,vec3(.041));
        float level=dot(paintLight,vec3(.24,.56,.2));
        // A cool shadow plane and warm key, with a little fill over the eyes.
        float litSide=smoothstep(.48,.69,level);
        vec3 lit=mix(vec3(.56,.5,.69),vec3(1.02,.96,.89),litSide);
        outgoingLight=mix(outgoingLight,diffuseColor.rgb*lit*sqrt(max(.13,level)),.46);
        outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(.76,.68,.76),vec3(1.018,.98,.956),smoothstep(.15,.94,level)),face*.57);
        float halo=pow(max(0.,dot(normalize(V+vec3(-.42,.82,.06)),normal)),12.);
        float glint=halo*(.13+.42*smoothstep(.66,.87,halo));
        // Narrow glints let curved hair read separately from fabric and skin.
        outgoingLight+=hair*glint*(.16+diffuseColor.rgb*.46)*min(1.,level);
        outgoingLight+=vec3(1.,.7,.38)*sheen*min(.66,level)*(.8+.62*hair);
        outgoingLight*=1.-(.32+.16*hair)*(1.-smoothstep(.00,.19,ndv))*(1.-face);
        #include <opaque_fragment>
      `,
          );
    };
  }
  return { apply, update, eyes: eyes.value, expression: expression.value, dyes: dyes.value };
}
