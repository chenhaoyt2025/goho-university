#include "goho_rack_010/rack_api.h"
#include "stmlib/utils/random.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

namespace {

constexpr std::uint32_t kHandle = 1U;
constexpr std::uint32_t kPortOddOrMain = 0U;
constexpr std::array<std::uint32_t, 5> kBlockPattern =
    {128U, 73U, 257U, 511U, 64U};
bool g_context_live = false;

void Check(bool condition, const char* message) {
  if (!condition) {
    std::cerr << "FAIL: " << message << '\n';
    std::exit(1);
  }
}

void ExpectStatus(std::int32_t actual, std::int32_t expected,
                  const char* message) {
  if (actual != expected) {
    std::cerr << "FAIL: " << message << " (actual=" << actual
              << ", expected=" << expected << ")\n";
    std::exit(1);
  }
}

struct SignalStats {
  double energy = 0.0;
  double channel_difference = 0.0;
  float peak = 0.0f;
  bool finite = true;
};

SignalStats Measure(const std::vector<float>& pcm) {
  SignalStats stats;
  for (std::size_t i = 0; i + 1U < pcm.size(); i += 2U) {
    const float left = pcm[i];
    const float right = pcm[i + 1U];
    stats.finite = stats.finite && std::isfinite(left) && std::isfinite(right);
    stats.energy += static_cast<double>(left) * left +
                    static_cast<double>(right) * right;
    stats.channel_difference += std::fabs(left - right);
    stats.peak = std::max(stats.peak, std::max(std::fabs(left), std::fabs(right)));
  }
  return stats;
}

double Difference(const std::vector<float>& a, const std::vector<float>& b) {
  Check(a.size() == b.size(), "PCM comparison sizes match");
  double result = 0.0;
  for (std::size_t i = 0U; i < a.size(); ++i)
    result += std::fabs(a[i] - b[i]);
  return result;
}

void StartContext() {
  if (g_context_live) {
    ExpectStatus(goho_rack_010_destroy(kHandle), GOHO_RACK_010_OK,
                 "dispose previous Rack context");
    g_context_live = false;
  }
  Check(goho_rack_010_create(GOHO_RACK_010_SAMPLE_RATE) == kHandle,
        "create 48 kHz Rack context");
  g_context_live = true;
}

void BeginEmptyPatch() {
  ExpectStatus(goho_rack_010_begin_patch(kHandle), GOHO_RACK_010_OK,
               "begin Rack patch transaction");
  ExpectStatus(goho_rack_010_clear_modules(kHandle), GOHO_RACK_010_OK,
               "clear Rack module draft");
}

void AddModule(std::uint32_t id, std::uint32_t type, const float* params,
               std::uint32_t count) {
  ExpectStatus(goho_rack_010_add_module(kHandle, id, type, params, count),
               GOHO_RACK_010_OK, "add Rack module instance");
}

void Connect(std::uint32_t source, std::uint32_t source_port,
             std::uint32_t destination, std::uint32_t destination_port) {
  ExpectStatus(goho_rack_010_connect_audio(kHandle, source, source_port,
      destination, destination_port), GOHO_RACK_010_OK,
      "connect typed module audio ports");
}

void ConnectMaster(std::uint32_t source, std::uint32_t source_port,
                   std::uint32_t master_port) {
  ExpectStatus(goho_rack_010_connect_master(kHandle, source, source_port,
      master_port), GOHO_RACK_010_OK, "connect module output to Master");
}

void AddCustomPassThrough(std::uint32_t instance_id) {
  ExpectStatus(goho_rack_010_custom_clear(kHandle, instance_id),
      GOHO_RACK_010_OK, "clear Custom graph");
  const float gain[] = {0.7f};
  ExpectStatus(goho_rack_010_custom_add_node_v2(kHandle, instance_id, 101U,
      GOHO_RACK_010_CUSTOM_AUDIO_INPUT, nullptr, 0U), GOHO_RACK_010_OK,
      "add Custom Audio Input");
  ExpectStatus(goho_rack_010_custom_add_node_v2(kHandle, instance_id, 102U,
      GOHO_RACK_010_CUSTOM_GAIN, gain, 1U), GOHO_RACK_010_OK,
      "add Custom Gain");
  ExpectStatus(goho_rack_010_custom_add_node_v2(kHandle, instance_id, 103U,
      GOHO_RACK_010_CUSTOM_AUDIO_OUTPUT, nullptr, 0U), GOHO_RACK_010_OK,
      "add Custom Audio Output");
  ExpectStatus(goho_rack_010_custom_connect_v2(kHandle, instance_id, 101U,
      0U, 102U, 0U), GOHO_RACK_010_OK, "connect Custom input to Gain");
  ExpectStatus(goho_rack_010_custom_connect_v2(kHandle, instance_id, 102U,
      0U, 103U, 0U), GOHO_RACK_010_OK, "connect Gain to Custom output");
}

void CommitAndActivate() {
  const std::uint32_t old_revision = goho_rack_010_active_revision(kHandle);
  ExpectStatus(goho_rack_010_commit_patch(kHandle), GOHO_RACK_010_OK,
               "compile and submit Rack graph");
  Check(goho_rack_010_active_revision(kHandle) == old_revision,
        "submitted graph is not active before an audio boundary");
  float first_sample[2] = {};
  ExpectStatus(goho_rack_010_process(kHandle, first_sample, 1U),
               GOHO_RACK_010_OK, "activate graph at process boundary");
  Check(goho_rack_010_active_revision(kHandle) == old_revision + 1U,
        "graph revision advances at process boundary");
}

void ConfigureScenario(const std::string& scenario, float clouds_blend = 0.82f,
                       float warps_algorithm = 0.55f,
                       float rings_brightness = 0.68f) {
  BeginEmptyPatch();
  ExpectStatus(goho_rack_010_set_master_gain(kHandle, 0.75f), GOHO_RACK_010_OK,
               "set finite Master gain");

  const float plaits_a[] = {2.0f, 57.0f, 0.63f, 0.41f, 0.72f};
  const float plaits_b[] = {10.0f, 69.0f, 0.39f, 0.77f, 0.24f};
  const float rings_a[] = {0.0f, 1.0f, 57.0f, 0.54f,
      rings_brightness, 0.35f, 0.47f, 1.0f};
  const float rings_b[] = {2.0f, 1.0f, 68.0f, 0.33f,
      0.43f, 0.61f, 0.72f, 1.0f};
  const float clouds[] = {0.0f, 0.47f, 0.28f, -5.0f, 0.78f,
      0.55f, clouds_blend, 0.0f, 0.12f, 0.18f, 0.66f};
  const float warps[] = {warps_algorithm, 0.61f, 0.72f, 0.84f, 0.0f, 48.0f};

  if (scenario == "rings" || scenario == "all") {
    AddModule(20U, GOHO_RACK_010_MODULE_RINGS, rings_a, 8U);
    if (scenario == "rings") {
      AddModule(21U, GOHO_RACK_010_MODULE_RINGS, rings_b, 8U);
      ConnectMaster(20U, kPortOddOrMain, GOHO_RACK_010_PORT_MASTER_L);
      ConnectMaster(21U, kPortOddOrMain, GOHO_RACK_010_PORT_MASTER_R);
    }
  }

  if (scenario == "clouds" || scenario == "all") {
    AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits_a, 5U);
    AddModule(30U, GOHO_RACK_010_MODULE_CLOUDS, clouds, 11U);
    if (scenario == "clouds") {
      Connect(10U, 0U, 30U, 0U);
      Connect(10U, 1U, 30U, 1U);
      ConnectMaster(30U, 0U, GOHO_RACK_010_PORT_MASTER_L);
      ConnectMaster(30U, 1U, GOHO_RACK_010_PORT_MASTER_R);
    }
  }

  if (scenario == "warps") {
    AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits_a, 5U);
    AddModule(11U, GOHO_RACK_010_MODULE_PLAITS, plaits_b, 5U);
    AddModule(40U, GOHO_RACK_010_MODULE_WARPS, warps, 6U);
    Connect(10U, 0U, 40U, 0U);
    Connect(11U, 0U, 40U, 1U);
    ConnectMaster(40U, 0U, GOHO_RACK_010_PORT_MASTER_L);
    ConnectMaster(40U, 1U, GOHO_RACK_010_PORT_MASTER_R);
  }

  if (scenario == "all") {
    AddModule(40U, GOHO_RACK_010_MODULE_WARPS, warps, 6U);
    AddModule(50U, GOHO_RACK_010_MODULE_CUSTOM, nullptr, 0U);
    AddCustomPassThrough(50U);
    Connect(10U, 0U, 20U, 0U);
    Connect(10U, 0U, 40U, 0U);
    Connect(20U, 0U, 40U, 1U);
    Connect(40U, 0U, 30U, 0U);
    Connect(40U, 1U, 30U, 1U);
    Connect(10U, 1U, 50U, 0U);
    ConnectMaster(30U, 0U, GOHO_RACK_010_PORT_MASTER_L);
    ConnectMaster(30U, 1U, GOHO_RACK_010_PORT_MASTER_R);
    ConnectMaster(50U, 0U, GOHO_RACK_010_PORT_MASTER_L);
  }

  CommitAndActivate();
  if (scenario == "rings" || scenario == "all") {
    ExpectStatus(goho_rack_010_trigger_module(kHandle, 20U), GOHO_RACK_010_OK,
                 "trigger first independent Rings voice");
    if (scenario == "rings")
      ExpectStatus(goho_rack_010_trigger_module(kHandle, 21U), GOHO_RACK_010_OK,
                   "trigger second independent Rings voice");
  }
}

std::vector<float> Render(std::uint32_t total_frames) {
  std::vector<float> result;
  result.reserve(static_cast<std::size_t>(total_frames) * 2U);
  std::size_t pattern_index = 0U;
  while (result.size() < static_cast<std::size_t>(total_frames) * 2U) {
    const std::size_t frames_left =
        (static_cast<std::size_t>(total_frames) * 2U - result.size()) / 2U;
    const std::uint32_t frames = static_cast<std::uint32_t>(std::min<std::size_t>(
        frames_left, kBlockPattern[pattern_index++ % kBlockPattern.size()]));
    const std::size_t old_size = result.size();
    result.resize(old_size + static_cast<std::size_t>(frames) * 2U);
    ExpectStatus(goho_rack_010_process(kHandle, result.data() + old_size, frames),
        GOHO_RACK_010_OK, "render variable-sized audio block");
  }
  return result;
}

void CheckAudible(const std::vector<float>& pcm, const char* label) {
  const SignalStats stats = Measure(pcm);
  Check(stats.finite, "DSP output is finite");
  Check(stats.energy > 0.01, label);
  Check(stats.peak <= 1.0f, "Master output is bounded");
}

std::vector<float> EmitScenario(const std::string& scenario,
                               std::uint32_t frames) {
  StartContext();
  ConfigureScenario(scenario);
  if (scenario == "rings") {
    std::vector<float> pcm = Render(frames);
    CheckAudible(pcm, "Rings generated audible PCM");
    return pcm;
  }
  std::vector<float> pcm = Render(frames);
  CheckAudible(pcm, scenario == "clouds" ? "Clouds generated audible PCM" :
      scenario == "warps" ? "Warps generated audible PCM" :
      "concurrent Mutable and Custom Rack generated audible PCM");
  return pcm;
}

void TestGraphValidation() {
  StartContext();
  BeginEmptyPatch();
  const float rings[] = {0, 1, 60, 0.5f, 0.5f, 0.5f, 0.5f, 1};
  const float clouds[] = {0, 0.5f, 0.5f, 0, 0.5f, 0.5f,
      1, 0, 0, 0, 0.5f};
  AddModule(1U, GOHO_RACK_010_MODULE_RINGS, rings, 8U);
  AddModule(2U, GOHO_RACK_010_MODULE_CLOUDS, clouds, 11U);
  ExpectStatus(goho_rack_010_connect_audio(kHandle, 1U, 2U, 2U, 0U),
      GOHO_RACK_010_INVALID_ARGUMENT, "reject invalid Rings output port");
  Connect(1U, 0U, 2U, 0U);
  Connect(2U, 0U, 1U, 0U);
  ExpectStatus(goho_rack_010_commit_patch(kHandle), GOHO_RACK_010_INVALID_GRAPH,
      "reject zero-delay feedback cycle");
  StartContext();
  BeginEmptyPatch();
  const float plaits[] = {0, 60, 0.5f, 0.5f, 0.5f};
  AddModule(1U, GOHO_RACK_010_MODULE_PLAITS, plaits, 5U);
  AddModule(2U, GOHO_RACK_010_MODULE_PLAITS, plaits, 5U);
  ExpectStatus(goho_rack_010_add_module(kHandle, 3U,
      GOHO_RACK_010_MODULE_PLAITS, plaits, 5U),
      GOHO_RACK_010_INVALID_ARGUMENT, "enforce two-instance Plaits limit");
  ExpectStatus(goho_rack_010_connect_master(kHandle, 1U, 0U,
      GOHO_RACK_010_PORT_MASTER_R + 1U), GOHO_RACK_010_INVALID_ARGUMENT,
      "reject invalid typed Master port");
  std::cerr << "PASS: invalid typed edges, feedback cycles and instance bounds\n";
}

void TestModulePcmAndIndependence() {
  StartContext();
  ConfigureScenario("rings");
  const auto rings_pcm = Render(8192U);
  CheckAudible(rings_pcm, "two Rings instances generated PCM");
  const SignalStats rings_stats = Measure(rings_pcm);
  Check(rings_stats.channel_difference > 0.1,
        "different Rings instances retain independent state and output");

  const auto render_rings_brightness = [](float brightness) {
    stmlib::Random::Seed(0x21U);
    StartContext();
    BeginEmptyPatch();
    const float rings[] = {0.0f, 1.0f, 57.0f, 0.54f,
        brightness, 0.35f, 0.47f, 1.0f};
    AddModule(20U, GOHO_RACK_010_MODULE_RINGS, rings, 8U);
    ConnectMaster(20U, 0U, GOHO_RACK_010_PORT_MASTER_L);
    CommitAndActivate();
    ExpectStatus(goho_rack_010_trigger_module(kHandle, 20U), GOHO_RACK_010_OK,
        "trigger Rings for parameter response test");
    return Render(8192U);
  };
  const auto rings_dark = render_rings_brightness(0.05f);
  const auto rings_bright = render_rings_brightness(0.95f);
  Check(Difference(rings_dark, rings_bright) > 0.1,
        "Rings brightness parameter changes rendered PCM");

  StartContext();
  BeginEmptyPatch();
  const float plaits_exciter[] = {2.0f, 57.0f, 0.63f, 0.41f, 0.72f};
  const float rings_external[] = {0.0f, 1.0f, 57.0f, 0.54f,
      0.68f, 0.35f, 0.47f, 0.0f};
  AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits_exciter, 5U);
  AddModule(20U, GOHO_RACK_010_MODULE_RINGS, rings_external, 8U);
  Connect(10U, 0U, 20U, 0U);
  ConnectMaster(20U, 0U, GOHO_RACK_010_PORT_MASTER_L);
  CommitAndActivate();
  const auto plaits_into_rings = Render(16384U);
  CheckAudible(plaits_into_rings, "Plaits excites Rings into Master L");

  StartContext();
  ConfigureScenario("clouds");
  const auto clouds_pcm = Render(32768U);
  CheckAudible(clouds_pcm, "Clouds processes real Plaits input");
  Check(Measure(clouds_pcm).channel_difference > 0.01,
        "Clouds L/R are independent outputs");

  const auto render_clouds_input = [](bool left_connected, bool right_connected) {
    stmlib::Random::Seed(0x21U);
    StartContext();
    BeginEmptyPatch();
    const float plaits[] = {2.0f, 57.0f, 0.63f, 0.41f, 0.72f};
    const float clouds[] = {0.0f, 0.47f, 0.28f, -5.0f, 0.25f,
        0.55f, 0.82f, 0.0f, 0.12f, 0.18f, 0.66f};
    AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits, 5U);
    AddModule(30U, GOHO_RACK_010_MODULE_CLOUDS, clouds, 11U);
    if (left_connected) Connect(10U, 0U, 30U, 0U);
    if (right_connected) Connect(10U, 0U, 30U, 1U);
    ConnectMaster(30U, 0U, GOHO_RACK_010_PORT_MASTER_L);
    ConnectMaster(30U, 1U, GOHO_RACK_010_PORT_MASTER_R);
    CommitAndActivate();
    return Render(16384U);
  };
  const auto clouds_left_only = render_clouds_input(true, false);
  const auto clouds_right_only = render_clouds_input(false, true);
  const auto clouds_both_mono = render_clouds_input(true, true);
  CheckAudible(clouds_left_only, "Clouds left-only input remains audible");
  CheckAudible(clouds_right_only, "Clouds right-only input remains audible");
  CheckAudible(clouds_both_mono, "Clouds dual-mono input remains audible");
  const double mono_energy = Measure(clouds_both_mono).energy;
  Check(std::fabs(Measure(clouds_left_only).energy - mono_energy) /
            mono_energy < 0.001 &&
        std::fabs(Measure(clouds_right_only).energy - mono_energy) /
            mono_energy < 0.001,
        "Clouds one-sided mono input has energy consistent with dual mono");
  Check(Difference(clouds_left_only, clouds_both_mono) /
            static_cast<double>(clouds_left_only.size()) < 1.0e-5 &&
        Difference(clouds_right_only, clouds_both_mono) /
            static_cast<double>(clouds_right_only.size()) < 1.0e-5,
        "Clouds one-sided input follows the dual-mono route within stochastic tolerance");

  StartContext();
  ConfigureScenario("warps");
  const auto warps_pcm = Render(8192U);
  CheckAudible(warps_pcm, "Warps processes two independent Plaits inputs");

  StartContext();
  ConfigureScenario("all");
  const auto concurrent_pcm = Render(32768U);
  CheckAudible(concurrent_pcm, "Plaits/Rings/Clouds/Warps/Custom run concurrently");
  Check(Measure(concurrent_pcm).channel_difference > 0.01,
        "concurrent Rack retains stereo channel separation");
  std::cerr << "PASS: Rings, Clouds, Warps and all-module concurrent PCM\n";
}

void TestParameterChangesAndRemoval() {
  StartContext();
  ConfigureScenario("warps", 0.82f, 0.08f);
  const auto before = Render(4096U);
  BeginEmptyPatch();
  const float plaits_a[] = {2.0f, 57.0f, 0.63f, 0.41f, 0.72f};
  const float plaits_b[] = {10.0f, 69.0f, 0.39f, 0.77f, 0.24f};
  const float warps[] = {0.91f, 0.61f, 0.72f, 0.84f, 0.0f, 48.0f};
  AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits_a, 5U);
  AddModule(11U, GOHO_RACK_010_MODULE_PLAITS, plaits_b, 5U);
  AddModule(40U, GOHO_RACK_010_MODULE_WARPS, warps, 6U);
  Connect(10U, 0U, 40U, 0U);
  Connect(11U, 0U, 40U, 1U);
  ConnectMaster(40U, 0U, GOHO_RACK_010_PORT_MASTER_L);
  ConnectMaster(40U, 1U, GOHO_RACK_010_PORT_MASTER_R);
  CommitAndActivate();
  const auto after = Render(4096U);
  Check(Difference(before, after) > 0.1,
        "Warps algorithm parameter changes rendered PCM");

  StartContext();
  ConfigureScenario("clouds", 0.0f);
  const auto dry_pcm = Render(16384U);
  BeginEmptyPatch();
  const float plaits[] = {2.0f, 57.0f, 0.63f, 0.41f, 0.72f};
  const float clouds[] = {0, 0.47f, 0.28f, -5, 0.78f,
      0.55f, 1.0f, 0, 0.12f, 0.18f, 0.66f};
  AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits, 5U);
  AddModule(30U, GOHO_RACK_010_MODULE_CLOUDS, clouds, 11U);
  Connect(10U, 0U, 30U, 0U);
  Connect(10U, 1U, 30U, 1U);
  ConnectMaster(30U, 0U, GOHO_RACK_010_PORT_MASTER_L);
  ConnectMaster(30U, 1U, GOHO_RACK_010_PORT_MASTER_R);
  CommitAndActivate();
  const auto wet_pcm = Render(16384U);
  Check(Difference(dry_pcm, wet_pcm) > 0.1,
        "Clouds Blend parameter changes processed PCM");

  BeginEmptyPatch();
  ExpectStatus(goho_rack_010_set_master_gain(kHandle, 0.5f), GOHO_RACK_010_OK,
      "set Master gain before removing modules");
  CommitAndActivate();
  const auto removed = Render(512U);
  Check(std::all_of(removed.begin(), removed.end(),
      [](float value) { return value == 0.0f; }),
      "removed modules no longer contribute to Rack output");
  std::cerr << "PASS: live DSP parameter changes and graph removal\n";
}

void TestStereoMasterContract() {
  const float plaits[] = {2.0f, 57.0f, 0.63f, 0.41f, 0.72f};
  const auto verify_mirrored = [&](std::uint32_t master_port) {
    StartContext();
    BeginEmptyPatch();
    AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits, 5U);
    ConnectMaster(10U, 0U, master_port);
    CommitAndActivate();
    const auto pcm = Render(2048U);
    CheckAudible(pcm, "single Master input produces audible PCM");
    for (std::size_t i = 0U; i < pcm.size(); i += 2U)
      Check(pcm[i] == pcm[i + 1U], "single Master input mirrors bit-exactly");
  };
  verify_mirrored(GOHO_RACK_010_PORT_MASTER_L);
  verify_mirrored(GOHO_RACK_010_PORT_MASTER_R);

  StartContext();
  BeginEmptyPatch();
  const float plaits_b[] = {10.0f, 69.0f, 0.39f, 0.77f, 0.24f};
  AddModule(10U, GOHO_RACK_010_MODULE_PLAITS, plaits, 5U);
  AddModule(11U, GOHO_RACK_010_MODULE_PLAITS, plaits_b, 5U);
  ConnectMaster(10U, 0U, GOHO_RACK_010_PORT_MASTER_L);
  ConnectMaster(11U, 0U, GOHO_RACK_010_PORT_MASTER_R);
  CommitAndActivate();
  const auto independent = Render(2048U);
  CheckAudible(independent, "dual Master input produces audible PCM");
  Check(Measure(independent).channel_difference > 0.1,
        "two connected Master sides remain independent");

  StartContext();
  BeginEmptyPatch();
  CommitAndActivate();
  const auto silent = Render(512U);
  Check(std::all_of(silent.begin(), silent.end(),
      [](float value) { return value == 0.0f; }),
      "unconnected Master outputs are silent");
  std::cerr << "PASS: Stereo Master L-only/R-only mirroring, independent L/R, silence\n";
}

}  // namespace

int main(int argc, char** argv) {
  if (argc >= 3 && std::strcmp(argv[1], "--emit") == 0) {
    const std::string scenario(argv[2]);
    const std::uint32_t frames = argc >= 4
        ? static_cast<std::uint32_t>(std::strtoul(argv[3], nullptr, 10))
        : 8192U;
    const auto start = std::chrono::steady_clock::now();
    const auto pcm = EmitScenario(scenario, frames);
    const auto elapsed = std::chrono::duration_cast<std::chrono::microseconds>(
        std::chrono::steady_clock::now() - start).count();
    std::cerr << "PCM_RENDER_US=" << elapsed << '\n';
    const std::size_t written = std::fwrite(pcm.data(), sizeof(float),
        pcm.size(), stdout);
    return written == pcm.size() ? 0 : 2;
  }
  Check(goho_rack_010_create(44100U) == 0U,
        "reject unsupported sample rate");
  TestGraphValidation();
  TestModulePcmAndIndependence();
  TestParameterChangesAndRemoval();
  TestStereoMasterContract();
  StartContext();
  const std::uint32_t context_bytes = goho_rack_010_context_bytes();
  const std::uint32_t context_pool_bytes =
      goho_rack_010_context_pool_bytes();
  Check(context_bytes > 1024U * 1024U,
        "Rack context contains original module buffers");
  Check(context_bytes == context_pool_bytes,
        "single context pool measurement is internally consistent");
  ExpectStatus(goho_rack_010_destroy(kHandle), GOHO_RACK_010_OK,
               "dispose final Rack context");
  g_context_live = false;
  std::cout << "PASS: Native Rack 010 suite; context_bytes=" << context_bytes
            << " pool_bytes=" << context_pool_bytes << '\n';
  return 0;
}
