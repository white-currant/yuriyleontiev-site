(function () {
  const assetRoot = new URL(".", document.currentScript.src);
  const vertexSource = `
    attribute vec2 point;
    varying vec2 screen;
    void main() {
      screen = point;
      gl_Position = vec4(point, 0.0, 1.0);
    }`;
  const fragmentSource = `
    precision mediump float;
    uniform sampler2D surface;
    uniform float angle;
    uniform vec3 air;
    varying vec2 screen;
    void main() {
      float rr = dot(screen, screen);
      if (rr > 1.0) discard;
      vec3 normal = vec3(screen, sqrt(1.0 - rr));
      vec3 axisNormal = vec3(normal.x, normal.y * .978 + normal.z * .208, normal.z * .978 - normal.y * .208);
      float longitude = atan(axisNormal.x, axisNormal.z) / 6.2831853 + .5 + angle;
      float latitude = .5 - asin(clamp(axisNormal.y, -1.0, 1.0)) / 3.1415927;
      vec2 uv = vec2(fract(longitude), latitude);
      vec3 land = texture2D(surface, uv).rgb;
      float seam = min(uv.x, 1.0 - uv.x);
      if (seam < .035) {
        vec3 other = texture2D(surface, vec2(1.0 - uv.x, latitude)).rgb;
        land = mix((land + other) * .5, land, smoothstep(0.0, .035, seam));
      }
      float day = max(dot(normal, normalize(vec3(-.62, .48, .62))), 0.0);
      float rim = pow(1.0 - normal.z, 3.5);
      vec3 lit = land * (.075 + .95 * day) + air * rim * (.11 + .35 * day);
      gl_FragColor = vec4(lit, 1.0 - smoothstep(.972, 1.0, rr));
    }`;

  function compile(gl, kind, source) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    return shader;
  }

  window.drawPlanetGlobe = function (canvas, { animate = true, onDraw } = {}) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const isSelene = canvas.dataset.world === "selene";
    const period = isSelene ? 140000 : 168000;
    let rotation = isSelene ? 36 : 57.6;
    let visible = !animate, automatic = animate, frame = 0, last = 0, renderer;
    const map = new Image();

    function draw() {
      if (!canvas.isConnected) return;
      if (renderer) renderer();
      else canvas.style.backgroundPosition = "center, " + ((rotation / 360 + .5) * 100 % 100) + "% center";
      if (onDraw) onDraw(rotation);
    }
    function tick(now) {
      frame = 0;
      if (!visible || !automatic || document.hidden || reduced.matches) return;
      if (!last) last = now;
      if (now - last >= 48) {
        rotation = (rotation + (now - last) * 360 / period) % 360;
        last = now;
        draw();
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      if (frame) cancelAnimationFrame(frame);
      frame = last = 0;
      if (!visible || document.hidden) return;
      draw();
      if (automatic && !reduced.matches) frame = requestAnimationFrame(tick);
    }
    if (animate) {
      new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
      new ResizeObserver(() => { if (visible) draw(); }).observe(canvas);
      document.addEventListener("visibilitychange", sync);
      reduced.addEventListener("change", sync);
    }
    map.onload = function () {
      if (!canvas.isConnected) return;
      const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: false, powerPreference: "low-power" });
      if (!gl) return;
      const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
      const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
      if (!vertex || !fragment) return;
      const program = gl.createProgram();
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const point = gl.getAttribLocation(program, "point");
      gl.enableVertexAttribArray(point);
      gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, map);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      if (isSelene) gl.uniform3f(gl.getUniformLocation(program, "air"), .42, .21, .12);
      else gl.uniform3f(gl.getUniformLocation(program, "air"), .17, .44, .77);
      const angle = gl.getUniformLocation(program, "angle");
      renderer = function () {
        const size = Math.min(430, Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 1.5)));
        if (!size || gl.isContextLost()) return;
        if (canvas.width !== size || canvas.height !== size) {
          canvas.width = canvas.height = size;
          gl.viewport(0, 0, size, size);
        }
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(angle, rotation / 360);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        canvas.classList.add("orbit-rendered");
      };
      canvas.addEventListener("webglcontextlost", () => {
        renderer = null;
        canvas.classList.remove("orbit-rendered");
        draw();
      }, { once: true });
      if (visible) draw();
    };
    map.src = new URL(canvas.dataset.world + ".webp", assetRoot).href;
    return {
      setRotation(next) { rotation = (next % 360 + 360) % 360; draw(); },
      rotateBy(delta) { rotation = ((rotation + delta) % 360 + 360) % 360; draw(); },
      setAutomatic(next) { automatic = animate && next; sync(); },
    };
  };
})();
