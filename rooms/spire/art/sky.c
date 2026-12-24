/*
 * The sky and the sea of cloud round the Spire, raymarched. It feeds the Blender scenes (scenes.py) two ways:
 *
 *   sky pano <mood> <width> <out.pfm>                     the whole sphere, as light and as the view through the glass
 *   sky cam  <mood> <w> <h> <cam.txt> <depth.bin> <out>   the outside picture's clouds: rgb and how much shows through,
 *                                                         stopped at the tower's own depth, so mist crosses in front of it
 *
 * gcc -O3 -march=native -ffast-math -fopenmp sky.c -o sky -lm.  World: metres, z up, cloud tops near z = 0.
 */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef struct { float x, y, z; } V;
static V v(float x, float y, float z) { V a = {x, y, z}; return a; }
static V add(V a, V b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
static V mul(V a, float s) { return v(a.x * s, a.y * s, a.z * s); }
static V had(V a, V b) { return v(a.x * b.x, a.y * b.y, a.z * b.z); }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V norm(V a) { return mul(a, 1.f / sqrtf(dot(a, a))); }
static V mix(V a, V b, float t) { return add(mul(a, 1 - t), mul(b, t)); }
static float cl(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
static float ss(float a, float b, float x) { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }

static unsigned h3(int x, int y, int z, int s) {
  unsigned h = (unsigned)x * 374761393u + (unsigned)y * 668265263u + (unsigned)z * 2147483647u + (unsigned)s * 1274126177u;
  h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; h *= 2246822519u; return h ^ (h >> 13);
}
static float r3(int x, int y, int z, int s) { return (h3(x, y, z, s) & 0xffffff) / 16777216.f; }
static int wrap(int a, int n) { a %= n; return a < 0 ? a + n : a; }
static float value(float x, float y, float z, int n, int s) {
  int ix = floorf(x), iy = floorf(y), iz = floorf(z); float fx = x - ix, fy = y - iy, fz = z - iz, o = 0;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10); fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  for (int c = 0; c < 8; c++) { int a = c & 1, b = c >> 1 & 1, d = c >> 2; o += (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (d ? fz : 1 - fz) * r3(wrap(ix + a, n), wrap(iy + b, n), wrap(iz + d, n), s); }
  return o;
}
static float worley(float x, float y, float z, int n, int s) {
  int ix = floorf(x), iy = floorf(y), iz = floorf(z); float best = 9;
  for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) for (int c = -1; c < 2; c++) {
    int X = ix + a, Y = iy + b, Z = iz + c, wx = wrap(X, n), wy = wrap(Y, n), wz = wrap(Z, n);
    float dx = X + r3(wx, wy, wz, s) - x, dy = Y + r3(wx, wy, wz, s + 1) - y, dz = Z + r3(wx, wy, wz, s + 2) - z, d = dx * dx + dy * dy + dz * dz;
    if (d < best) best = d;
  }
  return 1 - cl(sqrtf(best));
}
#define N 128
static float *puff, *fine;
static void bake(void) {
  puff = malloc(N * N * N * 4); fine = malloc(N * N * N * 4);
#pragma omp parallel for
  for (int k = 0; k < N; k++) for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) {
    float x = (float)i / N, y = (float)j / N, z = (float)k / N, w = 0, a = .58f, f = 0, b = .55f;
    for (int o = 0; o < 4; o++) { int n = 4 << o; w += a * worley(x * n, y * n, z * n, n, 10 + o * 7); a *= .48f; }
    for (int o = 0; o < 3; o++) { int n = 8 << o; f += b * worley(x * n, y * n, z * n, n, 90 + o * 7); b *= .5f; }
    puff[(k * N + j) * N + i] = w; fine[(k * N + j) * N + i] = f;
  }
}
static float tex(const float *t, float x, float y, float z) {
  x = (x - floorf(x)) * N; y = (y - floorf(y)) * N; z = (z - floorf(z)) * N;
  int i = x, j = y, k = z; float a = x - i, b = y - j, c = z - k; i &= N - 1; j &= N - 1; k &= N - 1;
  int i1 = (i + 1) & (N - 1), j1 = (j + 1) & (N - 1), k1 = (k + 1) & (N - 1);
#define T(K, J, I) t[((K) * N + (J)) * N + (I)]
  float p = (T(k, j, i) * (1 - a) + T(k, j, i1) * a) * (1 - b) + (T(k, j1, i) * (1 - a) + T(k, j1, i1) * a) * b;
  float q = (T(k1, j, i) * (1 - a) + T(k1, j, i1) * a) * (1 - b) + (T(k1, j1, i) * (1 - a) + T(k1, j1, i1) * a) * b;
  return p * (1 - c) + q * c;
}

/* ── the moods ── */
static float fineStars = .6f;
typedef struct { V sunDir, sun, zenith, mid, low, warm, wide, under; float stars, city, disc; } Mood;
static Mood M;
static void mood(const char *m) {
  memset(&M, 0, sizeof M);
  if (!strcmp(m, "day")) {        /* early, clear and gold */
    M.sunDir = norm(v(-.62f, .74f, .27f)); M.sun = v(9.5f, 6.9f, 4.4f);
    M.zenith = v(.075f, .19f, .46f); M.mid = v(.25f, .45f, .74f); M.low = v(.78f, .84f, .92f); M.warm = v(2.1f, 1.35f, .72f); M.wide = v(.5f, .3f, .14f);
    M.under = v(.30f, .36f, .46f); M.disc = 1;
  } else if (!strcmp(m, "night")) {
    M.sunDir = norm(v(-.55f, .6f, .62f)); M.sun = v(.17f, .215f, .30f);
    M.zenith = v(.0035f, .0065f, .017f); M.mid = v(.008f, .015f, .035f); M.low = v(.022f, .036f, .066f); M.warm = v(.05f, .036f, .03f); M.wide = v(.006f, .008f, .014f);
    M.under = v(.010f, .014f, .024f); M.stars = 1; M.city = 1;
  } else {                        /* dusk: the last light along the edge of the world */
    M.sunDir = norm(v(-.42f, .90f, .055f)); M.sun = v(2.3f, .92f, .40f);
    M.zenith = v(.006f, .013f, .036f); M.mid = v(.015f, .044f, .112f); M.low = v(.070f, .118f, .21f); M.warm = v(2.7f, 1.02f, .30f); M.wide = v(.125f, .046f, .038f);
    M.under = v(.018f, .028f, .055f); M.stars = .55f; M.city = .30f;
  }
}
static V heaven(V d, int stars) {
  float e = d.z, t = cl(e); V c = mix(M.low, M.mid, 1 - expf(-t * 9)); c = mix(c, M.zenith, 1 - expf(-t * 2.6f));
  if (e < 0) c = mul(M.low, 1.f / (1 - e * 3));
  V flat = norm(v(M.sunDir.x, M.sunDir.y, 0)); float az = dot(norm(v(d.x, d.y, 1e-4f)), flat), near = cl(.5f + .5f * az);
  c = add(c, mul(M.warm, powf(near, 14) * expf(-fabsf(e) * 19)));
  c = add(c, mul(M.wide, powf(near, 3.f) * expf(-fabsf(e) * 6.5f)));
  if (M.disc > 0) { float s = cl(dot(d, M.sunDir)); c = add(c, mul(v(1, .82f, .6f), 1.1f * powf(s, 90) + 5 * powf(s, 1800))); }
  if (stars && M.stars > 0 && e > .01f) {
    for (int o = 0; o < 2; o++) {
      float n = o ? 150 : 260; V p = mul(d, n); int x = floorf(p.x), y = floorf(p.y), z = floorf(p.z); float r = r3(x, y, z, 300 + o);
      if (r > (o ? .9965f : .987f)) {
        V q = norm(v(x + .3f + .4f * r3(x, y, z, 1), y + .3f + .4f * r3(x, y, z, 2), z + .3f + .4f * r3(x, y, z, 3))); float a = acosf(cl(dot(q, d)));
        float s = expf(-a * a / ((o ? 1.1e-6f : 3.8e-7f) * fineStars)) * (o ? 1.6f : .5f) * (.35f + r3(x, y, z, 4)) * M.stars * ss(.02f, .3f, e);
        c = add(c, mul(mix(v(1, .86f, .7f), v(.75f, .87f, 1), r3(x, y, z, 5)), s));
      }
    }
  }
  return c;
}

/* ── the clouds ── */
static float TOP = 150; /* nothing stands higher */
#define BOT -620.f
static float mound = 0; /* the picture from outside banks the cloud up round the tower's foot */
static float top2(float x, float y) {
  float a = tex(puff, x / 9200.f + .13f, y / 9200.f + .41f, .37f), b = tex(puff, x / 27000.f + .7f, y / 27000.f, .11f), c = tex(puff, x / 3100.f, y / 3100.f, .71f);
  float h = -470 + 640 * ss(.28f, .86f, a) * (.45f + .8f * b) + 170 * (c - .5f);
  float m = mound * expf(-(x * x + (y + 190) * (y + 190)) / (300.f * 300.f));
  return h * (1 - m) + (-20 + 190 * (c - .4f)) * m;
}
static float dens(V p, float lod) {
  if (p.z > TOP || p.z < BOT) return 0;
  float h = top2(p.x, p.y), d = (h - p.z) / 170.f;
  if (d < -1.1f) return 0;
  d += (tex(puff, p.x / 1500.f, p.y / 1500.f, p.z / 1500.f) - .56f) * 2.1f;
  if (d < -.35f) return 0;
  if (lod < 1) d -= (1 - lod) * .55f * (1 - tex(fine, p.x / 390.f, p.y / 390.f, p.z / 390.f)) * ss(1.3f, 0, d);
  if (mound > 0 && lod < .5f) d -= (1 - 2 * lod) * .30f * (1 - tex(fine, p.x / 118.f, p.y / 118.f, p.z / 118.f)) * ss(1.f, 0, d);
  return cl(d * 1.6f);
}
static float hg(float c, float g) { return (1 - g * g) / powf(1 + g * g - 2 * g * c, 1.5f); }
static float cityAt(float x, float y) {
  float a = tex(puff, x / 6000.f + .2f, y / 6000.f + .5f, .5f), b = tex(fine, x / 2600.f, y / 2600.f, .2f);
  return ss(.42f, .8f, a) * (.35f + 1.3f * b * b);
}
/* out: light gathered, returns what still shows through */
static float march(V o, V d, float far, V *out, unsigned seed) {
  V L = v(0, 0, 0); float T = 1, t0, t1; *out = L;
  if (fabsf(d.z) < 1e-5f) d.z = 1e-5f;
  float a = (TOP - o.z) / d.z, b = (BOT - o.z) / d.z; if (a > b) { float s = a; a = b; b = s; }
  t0 = a < 0 ? 0 : a; t1 = b; if (t1 <= t0) return 1;
  if (t1 > far) t1 = far;
  if (t1 > 70000) t1 = 70000;
  if (t0 >= t1) return 1;
  float cs = dot(d, M.sunDir), ph = .55f * hg(cs, .62f) + .45f * hg(cs, -.12f) + .25f, t = t0, j = (h3(seed, seed >> 9, 3, 77) & 1023) / 1024.f; int first = 1;
  V hz = heaven(norm(v(d.x, d.y, .012f)), 0); float distC = 0, w = 0;
  while (t < t1 && T > .012f) {
    float st = 14 + t * .0062f; if (first) { t += st * j; first = 0; }
    V p = add(o, mul(d, t)); float lod = cl(t / 16000.f), D = dens(p, lod);
    if (D > .004f) {
      float sd = 0, s = 26, q = 0; for (int i = 0; i < 6; i++) { q += s; sd += dens(add(p, mul(M.sunDir, q)), i > 1 ? 1 : lod) * s; s *= 1.75f; }
      float up = 0; up += dens(add(p, v(0, 0, 70)), 1) * 110 + dens(add(p, v(0, 0, 210)), 1) * 190;
      float od = sd * .011f, be = expf(-od) + .32f * expf(-od * .28f) + .10f * expf(-od * .07f), powder = 1 - .55f * expf(-D * 3.4f);
      V amb = add(mul(M.mid, .85f * expf(-up * .0052f)), mul(M.under, .8f)); amb = add(amb, mul(M.wide, .45f * expf(-up * .004f) * (.6f + .4f * cs)));
      V li = add(mul(M.sun, .118f * ph * be * powder), amb);
      if (M.city > 0) { float deep = cl((-40 - p.z) / 520.f); li = add(li, mul(v(1.15f, .60f, .25f), M.city * .62f * cityAt(p.x, p.y) * deep * deep)); }
      float ex = expf(-D * st * .016f), g = T * (1 - ex); L = add(L, mul(li, g)); distC += t * g; w += g; T *= ex;
    }
    t += st;
  }
  if (w > 0) { float hzd = 1 - expf(-powf(distC / w / 30000.f, 1.35f)); L = mix(L, mul(hz, w), hzd); }
  *out = L; return T;
}
static void pfm(const char *f, const float *d, int w, int h) { FILE *o = fopen(f, "wb"); fprintf(o, "PF\n%d %d\n-1.0\n", w, h); for (int y = h - 1; y >= 0; y--) fwrite(d + y * w * 3, 12, w, o); fclose(o); }
static float *frombin(const char *f, size_t n) { float *d = malloc(n * 4); FILE *i = fopen(f, "rb"); if (!i || fread(d, 4, n, i) != n) { fprintf(stderr, "bad %s\n", f); exit(1); } fclose(i); return d; }

int main(int c, char **a) {
  if (c < 5) return 2;
  bake(); mood(a[2]);
  if (!strcmp(a[1], "pano")) {
    int w = atoi(a[3]), h = w / 2; float *im = malloc((size_t)w * h * 12); V o = v(0, 0, 330);
#pragma omp parallel for schedule(dynamic, 8)
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
      float th = 2 * (float)M_PI * ((x + .5f) / w - .5f), e = (float)M_PI * (.5f - (y + .5f) / h); V d = v(cosf(e) * cosf(th), -cosf(e) * sinf(th), sinf(e)), L;
      float T = march(o, d, 1e9f, &L, y * w + x); V s = heaven(d, 1); if (d.z < 0) s = heaven(norm(v(d.x, d.y, .004f)), 0); s = add(L, mul(s, T)); memcpy(im + ((size_t)y * w + x) * 3, &s, 12);
    }
    pfm(a[4], im, w, h); return 0;
  }
  mound = 1; TOP = 260; fineStars = .13f;
  /* cam.txt: eye, right, up, forward (scaled so that eye + forward + x*right + y*up spans the frame at -1..1) */
  int w = atoi(a[3]), h = atoi(a[4]); float k[12]; FILE *f = fopen(a[5], "r"); for (int i = 0; i < 12; i++) if (fscanf(f, "%f", k + i) != 1) return 3; fclose(f);
  float *z = frombin(a[6], (size_t)w * h), *im = malloc((size_t)w * h * 16); V o = v(k[0], k[1], k[2]), R = v(k[3], k[4], k[5]), U = v(k[6], k[7], k[8]), F = v(k[9], k[10], k[11]);
#pragma omp parallel for schedule(dynamic, 8)
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    V d = norm(add(F, add(mul(R, 2 * (x + .5f) / w - 1), mul(U, 1 - 2 * (y + .5f) / h)))), L; float T = march(o, d, z[y * w + x], &L, y * w + x), *q = im + ((size_t)y * w + x) * 4;
    if (z[y * w + x] > 1e8f) { V s = d.z < 0 ? heaven(norm(v(d.x, d.y, .004f)), 0) : heaven(d, 1); L = add(L, mul(s, T)); T = 0; }
    q[0] = L.x; q[1] = L.y; q[2] = L.z; q[3] = T;
  }
  f = fopen(a[7], "wb"); fwrite(im, 16, (size_t)w * h, f); fclose(f); return 0;
}
