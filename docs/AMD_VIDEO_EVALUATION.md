# Radeon video enhancement evaluation

Build the prototype from a Visual Studio x64 Developer shell with the official [AMD AMF SDK](https://github.com/GPUOpen-LibrariesAndSDKs/AMF/tree/v1.4.36). Set `AMF_SDK` to that checkout or place it at `.cache/amf-sdk`.

```powershell
node scripts/build-amf-video.mjs
.\.cache\amf-video\tatakai-amf-video.exe --probe
$env:TATAKAI_AMF_BENCHMARK = '1'
npm run electron:dev
```

Select **AMD AMF benchmark** under video enhancement. Electron must use the same Radeon adapter as the helper. The probe checks that the AMD driver initializes VideoSR 1.0. Use an unenhanced run and an Anime4K Balanced run as baselines.

Compare 480p and 720p SDR clips at 2× on a discrete Radeon and an integrated Radeon. Use the same clips, playback rate, output size, and graphics driver for each comparison. Sample after startup, then check seeks, source changes, device failure, subtitle alignment, audio sync, and lines and text in motion. The benchmark emits `tatakai-amf-benchmark-frame` events with elapsed time, skipped frames, and video playback counters. Use the browser performance trace for Anime4K and use the unenhanced run's frame counters to establish the dropped-frame baseline.

Require a 95th-percentile processing time within one frame interval and no more than one additional percentage point of dropped frames. Promote AMF when it passes and is at least 10% faster at comparable quality, or when AMF passes on hardware where Anime4K misses the gates. The AMF engine is available for evaluation in the unpackaged desktop app.
