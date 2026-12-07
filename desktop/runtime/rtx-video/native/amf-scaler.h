#pragma once
#include <core/Factory.h>
#include <components/HQScaler.h>
#include <memory>
#include <type_traits>

class AmfScaler {
    using Library = std::unique_ptr<std::remove_pointer_t<HMODULE>, decltype(&FreeLibrary)>;
    Library library{LoadLibraryExW(AMF_DLL_NAME, nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32), &FreeLibrary};
    amf::AMFFactory* factory = nullptr;
    amf::AMFContextPtr context;
    amf::AMFComponentPtr scaler;
    amf::AMFDataPtr output;
    int sharpness = 0;

    static void require(AMF_RESULT result, const char* action) {
        if (result != AMF_OK) throw std::runtime_error(std::string(action) + " (AMF " + std::to_string(result) + ")");
    }

public:
    explicit AmfScaler(ID3D11Device* device) {
        if (!library) throw std::runtime_error("The AMD driver does not provide the AMF runtime.");
        const auto initialize = reinterpret_cast<AMFInit_Fn>(GetProcAddress(library.get(), AMF_INIT_FUNCTION_NAME));
        if (!initialize) throw std::runtime_error("AMF initialization is unavailable.");
        require(initialize(AMF_FULL_VERSION, &factory), "Initialize AMD AMF");
        require(factory->CreateContext(&context), "Create AMD AMF context");
        require(context->InitDX11(device), "Initialize AMD D3D11 device");
        configure(854, 480, 1708, 960);
    }

    ~AmfScaler() {
        output.Release();
        if (scaler) scaler->Terminate();
        scaler.Release();
        if (context) context->Terminate();
    }

    void configure(unsigned width, unsigned height, unsigned outputWidth, unsigned outputHeight) {
        output.Release();
        if (scaler) scaler->Terminate();
        scaler.Release();
        require(factory->CreateComponent(context, AMFHQScaler, &scaler), "Create AMD video scaler");
        require(scaler->SetProperty(AMF_HQ_SCALER_ENGINE_TYPE, static_cast<amf_int64>(amf::AMF_MEMORY_DX11)), "Select AMD D3D11 output");
        require(scaler->SetProperty(AMF_HQ_SCALER_ALGORITHM, static_cast<amf_int64>(AMF_HQ_SCALER_ALGORITHM_VIDEOSR1_0)), "Select AMD VideoSR 1.0");
        require(scaler->SetProperty(AMF_HQ_SCALER_OUTPUT_SIZE, AMFConstructSize(outputWidth, outputHeight)), "Set AMD output size");
        require(scaler->Init(amf::AMF_SURFACE_BGRA, width, height), "Initialize AMD video scaler");
        sharpness = 0;
    }

    ID3D11Texture2D* scale(ID3D11Texture2D* input, int quality) {
        output.Release();
        if (quality != sharpness) {
            require(scaler->SetProperty(AMF_HQ_SCALER_SHARPNESS, 0.25 + 0.125 * quality), "Set AMD sharpening");
            sharpness = quality;
        }
        amf::AMFSurfacePtr surface;
        require(context->CreateSurfaceFromDX11Native(input, &surface, nullptr), "Wrap AMD input texture");
        require(scaler->SubmitInput(surface), "Submit frame to AMD scaler");
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(500);
        for (;;) {
            const auto status = scaler->QueryOutput(&output);
            if (status == AMF_OK && output) break;
            if (status != AMF_REPEAT && status != AMF_OK) require(status, "Read AMD video output");
            if (std::chrono::steady_clock::now() >= deadline) throw std::runtime_error("AMD video output timed out.");
            Sleep(0);
        }
        amf::AMFSurfacePtr frame(output);
        const auto plane = frame ? frame->GetPlaneAt(0) : nullptr;
        if (!plane || !plane->GetNative()) throw std::runtime_error("AMD returned no D3D11 texture.");
        return static_cast<ID3D11Texture2D*>(plane->GetNative());
    }
};
