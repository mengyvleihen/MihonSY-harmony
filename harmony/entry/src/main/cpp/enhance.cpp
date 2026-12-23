// NAPI image processing core for MihonSY Harmony: Lanczos3 / Catmull-Rom resampling,
// guided-filter denoise and area downscale. All functions work on RGBA8888 byte buffers.

#include "napi/native_api.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace {

constexpr double kPi = 3.14159265358979323846;

double lanczos3(double x) {
    x = std::fabs(x);
    if (x < 1e-9) {
        return 1.0;
    }
    if (x >= 3.0) {
        return 0.0;
    }
    double px = kPi * x;
    return (std::sin(px) / px) * (std::sin(px / 3.0) / (px / 3.0));
}

double catmullRom(double x) {
    x = std::fabs(x);
    if (x < 1.0) {
        return 1.5 * x * x * x - 2.5 * x * x + 1.0;
    }
    if (x < 2.0) {
        return -0.5 * x * x * x + 2.5 * x * x - 4.0 * x + 2.0;
    }
    return 0.0;
}

// kernel: 2 = Lanczos3, 3 = Catmull-Rom
double sampleKernel(int kernel, double x) {
    if (kernel == 3) {
        return catmullRom(x);
    }
    return lanczos3(x);
}

int kernelRadius(int kernel) {
    return kernel == 3 ? 2 : 3;
}

struct Tap {
    int start = 0;
    int count = 0;
    std::vector<int> idx;
    std::vector<double> w;
};

Tap buildTaps(int srcLen, int dstLen, int kernel) {
    Tap t;
    int radius = kernelRadius(kernel);
    double support = static_cast<double>(radius);
    double scale = static_cast<double>(srcLen) / static_cast<double>(dstLen);
    double filterScale = scale > 1.0 ? scale : 1.0;
    double filterSupport = support * filterScale;
    t.idx.resize(static_cast<size_t>(dstLen) * static_cast<size_t>(2 * radius + 2));
    t.w.resize(static_cast<size_t>(dstLen) * static_cast<size_t>(2 * radius + 2));
    int maxTaps = 0;
    for (int d = 0; d < dstLen; ++d) {
        double center = (d + 0.5) * scale - 0.5;
        int left = static_cast<int>(std::floor(center - filterSupport));
        int right = static_cast<int>(std::ceil(center + filterSupport));
        if (left < 0) {
            left = 0;
        }
        if (right > srcLen - 1) {
            right = srcLen - 1;
        }
        int count = right - left + 1;
        if (count < 1) {
            count = 1;
        }
        if (count > 2 * radius + 2) {
            count = 2 * radius + 2;
        }
        if (count > maxTaps) {
            maxTaps = count;
        }
    }
    t.idx.resize(static_cast<size_t>(dstLen) * static_cast<size_t>(maxTaps));
    t.w.resize(static_cast<size_t>(dstLen) * static_cast<size_t>(maxTaps));
    t.count = maxTaps;
    for (int d = 0; d < dstLen; ++d) {
        double center = (d + 0.5) * scale - 0.5;
        int left = static_cast<int>(std::floor(center - filterSupport));
        int right = static_cast<int>(std::ceil(center + filterSupport));
        if (left < 0) {
            left = 0;
        }
        if (right > srcLen - 1) {
            right = srcLen - 1;
        }
        int count = right - left + 1;
        if (count < 1) {
            count = 1;
        }
        if (count > maxTaps) {
            count = maxTaps;
        }
        double sum = 0.0;
        for (int i = 0; i < count; ++i) {
            int s = left + i;
            if (s < 0) {
                s = 0;
            }
            if (s > srcLen - 1) {
                s = srcLen - 1;
            }
            double dist = (center - static_cast<double>(s)) / filterScale;
            double wv = sampleKernel(kernel, dist);
            t.idx[static_cast<size_t>(d) * maxTaps + i] = s;
            t.w[static_cast<size_t>(d) * maxTaps + i] = wv;
            sum += wv;
        }
        if (std::fabs(sum) < 1e-9) {
            sum = 1.0;
        }
        for (int i = 0; i < count; ++i) {
            t.w[static_cast<size_t>(d) * maxTaps + i] /= sum;
        }
        for (int i = count; i < maxTaps; ++i) {
            t.idx[static_cast<size_t>(d) * maxTaps + i] = left < srcLen ? left : srcLen - 1;
            t.w[static_cast<size_t>(d) * maxTaps + i] = 0.0;
        }
    }
    return t;
}

bool getInputBuffer(napi_env env, napi_value value, uint8_t** data, size_t* len, napi_typedarray_type* type, napi_value* arraybuffer,
                    size_t* byteOffset) {
    bool isArrayBuffer = false;
    napi_is_arraybuffer(env, value, &isArrayBuffer);
    if (isArrayBuffer) {
        void* ptr = nullptr;
        size_t l = 0;
        if (napi_get_arraybuffer_info(env, value, &ptr, &l) != napi_ok) {
            return false;
        }
        *data = static_cast<uint8_t*>(ptr);
        *len = l;
        *type = napi_uint8_array;
        *arraybuffer = value;
        *byteOffset = 0;
        return true;
    }
    bool isTypedArray = false;
    napi_is_typedarray(env, value, &isTypedArray);
    if (!isTypedArray) {
        return false;
    }
    napi_value ab = nullptr;
    size_t offset = 0;
    size_t l = 0;
    void* ptr = nullptr;
    napi_typedarray_type t = napi_uint8_array;
    if (napi_get_typedarray_info(env, value, &t, &l, &ptr, &ab, &offset) != napi_ok) {
        return false;
    }
    *data = static_cast<uint8_t*>(ptr);
    *len = l;
    *type = t;
    *arraybuffer = ab;
    *byteOffset = offset;
    return true;
}

int argInt(napi_env env, napi_value value, int def) {
    int32_t out = 0;
    if (napi_get_value_int32(env, value, &out) != napi_ok) {
        return def;
    }
    return out;
}

double argDouble(napi_env env, napi_value value, double def) {
    double out = 0;
    if (napi_get_value_double(env, value, &out) != napi_ok) {
        return def;
    }
    return out;
}

napi_value makeError(napi_env env, const char* msg) {
    napi_throw_error(env, nullptr, msg);
    return nullptr;
}

napi_value resampleImpl(napi_env env, napi_callback_info info) {
    size_t argc = 6;
    napi_value args[6];
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 6) {
        return makeError(env, "resample(src, srcW, srcH, dstW, dstH, kernel)");
    }
    uint8_t* src = nullptr;
    size_t srcLen = 0;
    napi_typedarray_type t = napi_uint8_array;
    napi_value ab = nullptr;
    size_t off = 0;
    if (!getInputBuffer(env, args[0], &src, &srcLen, &t, &ab, &off)) {
        return makeError(env, "first argument must be an ArrayBuffer");
    }
    int sw = argInt(env, args[1], 0);
    int sh = argInt(env, args[2], 0);
    int dw = argInt(env, args[3], 0);
    int dh = argInt(env, args[4], 0);
    int kernel = argInt(env, args[5], 2);
    if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) {
        return makeError(env, "invalid dimensions");
    }
    if (srcLen < static_cast<size_t>(sw) * static_cast<size_t>(sh) * 4) {
        return makeError(env, "source buffer smaller than srcW*srcH*4");
    }
    size_t dstLen = static_cast<size_t>(dw) * static_cast<size_t>(dh) * 4;
    void* dstPtr = nullptr;
    napi_value out = nullptr;
    if (napi_create_arraybuffer(env, dstLen, &dstPtr, &out) != napi_ok) {
        return makeError(env, "out of memory");
    }
    uint8_t* dst = static_cast<uint8_t*>(dstPtr);
    Tap xt = buildTaps(sw, dw, kernel);
    Tap yt = buildTaps(sh, dh, kernel);
    std::vector<float> tmp(static_cast<size_t>(dw) * static_cast<size_t>(sh));
    int xTaps = xt.count;
    int yTaps = yt.count;

    for (int c = 0; c < 4; ++c) {
        // horizontal pass: sw x sh -> dw x sh
        for (int y = 0; y < sh; ++y) {
            const uint8_t* row = src + static_cast<size_t>(y) * sw * 4;
            float* trow = tmp.data() + static_cast<size_t>(y) * dw;
            for (int x = 0; x < dw; ++x) {
                const int* idx = xt.idx.data() + static_cast<size_t>(x) * xTaps;
                const double* w = xt.w.data() + static_cast<size_t>(x) * xTaps;
                double acc = 0.0;
                for (int i = 0; i < xTaps; ++i) {
                    acc += static_cast<double>(row[idx[i] * 4 + c]) * w[i];
                }
                trow[x] = static_cast<float>(acc);
            }
        }
        // vertical pass: dw x sh -> dw x dh
        for (int y = 0; y < dh; ++y) {
            const int* idx = yt.idx.data() + static_cast<size_t>(y) * yTaps;
            const double* w = yt.w.data() + static_cast<size_t>(y) * yTaps;
            uint8_t* drow = dst + static_cast<size_t>(y) * dw * 4;
            for (int x = 0; x < dw; ++x) {
                double acc = 0.0;
                for (int i = 0; i < yTaps; ++i) {
                    acc += static_cast<double>(tmp[static_cast<size_t>(idx[i]) * dw + x]) * w[i];
                }
                int v = static_cast<int>(acc + 0.5);
                if (v < 0) {
                    v = 0;
                }
                if (v > 255) {
                    v = 255;
                }
                drow[x * 4 + c] = static_cast<uint8_t>(v);
            }
        }
    }
    return out;
}

void boxMean(const std::vector<double>& src, std::vector<double>& dst, int w, int h, int r) {
    // Separable box mean with edge clamping using prefix sums, O(N).
    std::vector<double> tmp(static_cast<size_t>(w) * h);
    std::vector<double> prefix(static_cast<size_t>(std::max(w, h)) + 1);
    for (int y = 0; y < h; ++y) {
        const double* row = src.data() + static_cast<size_t>(y) * w;
        double* trow = tmp.data() + static_cast<size_t>(y) * w;
        prefix[0] = 0.0;
        for (int x = 0; x < w; ++x) {
            prefix[static_cast<size_t>(x) + 1] = prefix[static_cast<size_t>(x)] + row[x];
        }
        for (int x = 0; x < w; ++x) {
            int lo = x - r < 0 ? 0 : x - r;
            int hi = x + r > w - 1 ? w - 1 : x + r;
            trow[x] = (prefix[static_cast<size_t>(hi) + 1] - prefix[static_cast<size_t>(lo)]) / (hi - lo + 1);
        }
    }
    for (int x = 0; x < w; ++x) {
        prefix[0] = 0.0;
        for (int y = 0; y < h; ++y) {
            prefix[static_cast<size_t>(y) + 1] = prefix[static_cast<size_t>(y)] + tmp[static_cast<size_t>(y) * w + x];
        }
        for (int y = 0; y < h; ++y) {
            int lo = y - r < 0 ? 0 : y - r;
            int hi = y + r > h - 1 ? h - 1 : y + r;
            dst[static_cast<size_t>(y) * w + x] = (prefix[static_cast<size_t>(hi) + 1] - prefix[static_cast<size_t>(lo)]) / (hi - lo + 1);
        }
    }
}

// Guided filter (single channel) using the luma plane as guide.
void guidedFilter(const std::vector<double>& guide, std::vector<double>& p, int w, int h, int r, double eps) {
    size_t n = static_cast<size_t>(w) * h;
    std::vector<double> meanI(n);
    std::vector<double> meanP(n);
    std::vector<double> corrI(n);
    std::vector<double> corrIP(n);
    std::vector<double> prod(n);
    boxMean(guide, meanI, w, h, r);
    boxMean(p, meanP, w, h, r);
    for (size_t i = 0; i < n; ++i) {
        prod[i] = guide[i] * guide[i];
    }
    boxMean(prod, corrI, w, h, r);
    for (size_t i = 0; i < n; ++i) {
        prod[i] = guide[i] * p[i];
    }
    boxMean(prod, corrIP, w, h, r);
    std::vector<double> a(n);
    std::vector<double> b(n);
    for (size_t i = 0; i < n; ++i) {
        double varI = corrI[i] - meanI[i] * meanI[i];
        double covIP = corrIP[i] - meanI[i] * meanP[i];
        double ai = covIP / (varI + eps);
        a[i] = ai;
        b[i] = meanP[i] - ai * meanI[i];
    }
    std::vector<double> meanA(n);
    std::vector<double> meanB(n);
    boxMean(a, meanA, w, h, r);
    boxMean(b, meanB, w, h, r);
    for (size_t i = 0; i < n; ++i) {
        p[i] = meanA[i] * guide[i] + meanB[i];
    }
}

napi_value denoiseImpl(napi_env env, napi_callback_info info) {
    size_t argc = 5;
    napi_value args[5];
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 5) {
        return makeError(env, "denoise(src, width, height, radius, eps)");
    }
    uint8_t* src = nullptr;
    size_t srcLen = 0;
    napi_typedarray_type t = napi_uint8_array;
    napi_value ab = nullptr;
    size_t off = 0;
    if (!getInputBuffer(env, args[0], &src, &srcLen, &t, &ab, &off)) {
        return makeError(env, "first argument must be an ArrayBuffer");
    }
    int w = argInt(env, args[1], 0);
    int h = argInt(env, args[2], 0);
    int r = argInt(env, args[3], 2);
    double eps = argDouble(env, args[4], 96.0);
    if (w <= 0 || h <= 0) {
        return makeError(env, "invalid dimensions");
    }
    size_t n = static_cast<size_t>(w) * static_cast<size_t>(h);
    if (srcLen < n * 4) {
        return makeError(env, "source buffer smaller than width*height*4");
    }
    if (r < 1) {
        r = 1;
    }
    void* dstPtr = nullptr;
    napi_value out = nullptr;
    if (napi_create_arraybuffer(env, n * 4, &dstPtr, &out) != napi_ok) {
        return makeError(env, "out of memory");
    }
    uint8_t* dst = static_cast<uint8_t*>(dstPtr);
    std::memcpy(dst, src, n * 4);

    std::vector<double> guide(n);
    for (size_t i = 0; i < n; ++i) {
        guide[i] = 0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2];
    }
    std::vector<double> plane(n);
    for (int c = 0; c < 3; ++c) {
        for (size_t i = 0; i < n; ++i) {
            plane[i] = static_cast<double>(src[i * 4 + c]);
        }
        guidedFilter(guide, plane, w, h, r, eps);
        for (size_t i = 0; i < n; ++i) {
            double v = plane[i] + 0.5;
            int iv = static_cast<int>(v);
            if (iv < 0) {
                iv = 0;
            }
            if (iv > 255) {
                iv = 255;
            }
            dst[i * 4 + c] = static_cast<uint8_t>(iv);
        }
    }
    return out;
}

napi_value areaDownscaleImpl(napi_env env, napi_callback_info info) {
    size_t argc = 5;
    napi_value args[5];
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 5) {
        return makeError(env, "areaDownscale(src, srcW, srcH, dstW, dstH)");
    }
    uint8_t* src = nullptr;
    size_t srcLen = 0;
    napi_typedarray_type t = napi_uint8_array;
    napi_value ab = nullptr;
    size_t off = 0;
    if (!getInputBuffer(env, args[0], &src, &srcLen, &t, &ab, &off)) {
        return makeError(env, "first argument must be an ArrayBuffer");
    }
    int sw = argInt(env, args[1], 0);
    int sh = argInt(env, args[2], 0);
    int dw = argInt(env, args[3], 0);
    int dh = argInt(env, args[4], 0);
    if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) {
        return makeError(env, "invalid dimensions");
    }
    if (srcLen < static_cast<size_t>(sw) * static_cast<size_t>(sh) * 4) {
        return makeError(env, "source buffer smaller than srcW*srcH*4");
    }
    void* dstPtr = nullptr;
    napi_value out = nullptr;
    size_t dstLen = static_cast<size_t>(dw) * static_cast<size_t>(dh) * 4;
    if (napi_create_arraybuffer(env, dstLen, &dstPtr, &out) != napi_ok) {
        return makeError(env, "out of memory");
    }
    uint8_t* dst = static_cast<uint8_t*>(dstPtr);
    double sx = static_cast<double>(sw) / static_cast<double>(dw);
    double sy = static_cast<double>(sh) / static_cast<double>(dh);
    for (int y = 0; y < dh; ++y) {
        int y0 = static_cast<int>(std::floor(y * sy));
        int y1 = static_cast<int>(std::ceil((y + 1) * sy));
        if (y1 <= y0) {
            y1 = y0 + 1;
        }
        if (y1 > sh) {
            y1 = sh;
        }
        for (int x = 0; x < dw; ++x) {
            int x0 = static_cast<int>(std::floor(x * sx));
            int x1 = static_cast<int>(std::ceil((x + 1) * sx));
            if (x1 <= x0) {
                x1 = x0 + 1;
            }
            if (x1 > sw) {
                x1 = sw;
            }
            double s0 = 0;
            double s1 = 0;
            double s2 = 0;
            double s3 = 0;
            int cnt = 0;
            for (int yy = y0; yy < y1; ++yy) {
                const uint8_t* row = src + static_cast<size_t>(yy) * sw * 4;
                for (int xx = x0; xx < x1; ++xx) {
                    s0 += row[xx * 4];
                    s1 += row[xx * 4 + 1];
                    s2 += row[xx * 4 + 2];
                    s3 += row[xx * 4 + 3];
                    cnt++;
                }
            }
            if (cnt < 1) {
                cnt = 1;
            }
            size_t o = (static_cast<size_t>(y) * dw + x) * 4;
            dst[o] = static_cast<uint8_t>(s0 / cnt + 0.5);
            dst[o + 1] = static_cast<uint8_t>(s1 / cnt + 0.5);
            dst[o + 2] = static_cast<uint8_t>(s2 / cnt + 0.5);
            dst[o + 3] = static_cast<uint8_t>(s3 / cnt + 0.5);
        }
    }
    return out;
}

} // namespace

EXTERN_C_START
static napi_value Init(napi_env env, napi_value exports) {
    napi_property_descriptor desc[] = {
        {"resample", nullptr, resampleImpl, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"denoise", nullptr, denoiseImpl, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"areaDownscale", nullptr, areaDownscaleImpl, nullptr, nullptr, nullptr, napi_default, nullptr},
    };
    napi_define_properties(env, exports, sizeof(desc) / sizeof(desc[0]), desc);
    return exports;
}
EXTERN_C_END

static napi_module demoModule = {
    .nm_version = 1,
    .nm_flags = 0,
    .nm_filename = nullptr,
    .nm_register_func = Init,
    .nm_modname = "enhance",
    .nm_priv = ((void*)0),
    .reserved = {0},
};

extern "C" __attribute__((constructor)) void RegisterEnhanceModule(void) {
    napi_module_register(&demoModule);
}
