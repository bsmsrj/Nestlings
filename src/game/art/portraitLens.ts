import * as T from 'three';

// One scene render with depth. Defocus distant scenery while leaving the
// character, nearer objects, and the rhythm UI at native resolution.
export function portraitLens(renderer: T.WebGLRenderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    samples: 2,
    type: T.HalfFloatType,
  });
  const quad = new T.Scene(),
    screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new T.Vector2();
  const lens = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      picture: { value: target.texture },
      depthMap: { value: target.depthTexture },
      clips: { value: new T.Vector2() },
      distanceM: { value: 1 },
      size: { value: size },
    },
    vertexShader: `varying vec2 tex;
      void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 tex;
      uniform sampler2D picture;
      uniform highp sampler2D depthMap;
      uniform vec2 clips;
      uniform vec2 size;
      uniform float distanceM;
      float depth(vec2 p){
        float d=texture2D(depthMap,p).r;
        return clips.x*clips.y/(clips.y+d*(clips.x-clips.y));
      }
      void main(){
        float diff=depth(tex)-distanceM;
        float blur=smoothstep(.38,3.4,diff);
        vec3 color=texture2D(picture,tex).rgb;
        if(blur>.005){
          vec2 stepUV=vec2(size.y/size.x,1.)*.009*blur;
          vec2 spin=vec2(.96,.28);
          float weight=1.;
          for(int i=0;i<16;i++){
            spin=mat2(-.73737,.67549,-.67549,-.73737)*spin;
            vec2 tap=tex+stepUV*spin*sqrt((float(i)+.5)/16.);
            float w=smoothstep(.2,.6,depth(tap)-distanceM);
            color+=texture2D(picture,tap).rgb*w;
            weight+=w;
          }
          color/=weight;
          color*=mix(vec3(1.),vec3(.76,.79,.88),blur);
        }
        gl_FragColor=vec4(color*(1.-.36*dot(tex-.5,tex-.5)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const plane = new T.PlaneGeometry(2, 2);
  quad.add(new T.Mesh(plane, lens));
  return {
    render(scene: T.Scene, camera: T.PerspectiveCamera, focus: number) {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      lens.uniforms.clips.value.set(camera.near, camera.far);
      lens.uniforms.distanceM.value = focus;
      renderer.setRenderTarget(target);
      try {
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(null);
      }
      renderer.render(quad, screen);
    },
    dispose() {
      target.dispose();
      plane.dispose();
      lens.dispose();
    },
  };
}
