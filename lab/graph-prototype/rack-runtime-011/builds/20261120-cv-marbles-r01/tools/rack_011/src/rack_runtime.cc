#include "goho_rack_011/rack_api.h"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>

#include "clouds/dsp/granular_processor.h"
#include "beads/dsp/processor.h"
#include "goho_dsp/effects/reverb.h"
#include "goho_dsp/filter/biquad_design.h"
#include "goho_dsp/oscillator/sine_oscillator.h"
#include "plaits/dsp/voice.h"
#include "rings/dsp/part.h"
#include "rings/dsp/strummer.h"
#include "stmlib/utils/buffer_allocator.h"
#include "stmlib/utils/gate_flags.h"
#include "stmlib/utils/random.h"
#include "warps/dsp/modulator.h"
#include "marbles/random/t_generator.h"
#include "marbles/random/x_y_generator.h"
#include "marbles/random/random_stream.h"
#include "marbles/random/random_generator.h"

namespace {

constexpr std::size_t kStatePoolSize = GOHO_RACK_011_MAX_MODULES;
constexpr std::size_t kBeadsStatePoolSize = GOHO_RACK_011_MAX_MODULES;
constexpr std::size_t kBeadsBlockFrames = 12U;
constexpr std::size_t kVoiceWorkspaceBytes = 48U * 1024U;
constexpr std::size_t kCloudsLargeBytes = 118784U;
constexpr std::size_t kCloudsSmallBytes = 65536U - 128U;
constexpr std::size_t kCloudsBlockFrames = clouds::kMaxBlockSize;
constexpr std::size_t kWarpsBlockFrames = warps::kMaxBlockSize;
constexpr std::size_t kRingsBlockFrames = rings::kMaxBlockSize;
constexpr std::size_t kFifoFrames = 1024U;
constexpr float kMasterLimit = 0.98f;
constexpr float kMaxMasterGain = 2.0f;
constexpr float kMinFilterHz = 20.0f;
constexpr float kMaxFilterHz = 20000.0f;
constexpr float kMinFilterQ = 0.5f;
constexpr float kMaxFilterQ = 20.0f;
constexpr float kMaxCustomGain = 4.0f;
constexpr std::size_t kCustomNodes = GOHO_RACK_011_CUSTOM_MAX_NODES;
constexpr std::size_t kCustomEdges = GOHO_RACK_011_CUSTOM_MAX_CONNECTIONS;
constexpr std::size_t kCustomInputs = GOHO_RACK_011_CUSTOM_MIXER_INPUTS;
constexpr std::size_t kReverbSamples =
    goho::dsp::effects::kReverbBufferSamples;

struct Frame {
  float left;
  float right;
};

struct FrameFifo {
  Frame data[kFifoFrames] = {};
  std::size_t head = 0U;
  std::size_t tail = 0U;
  std::size_t count = 0U;

  void Clear() { head = tail = count = 0U; }
  bool Push(float left, float right) {
    if (count == kFifoFrames) return false;
    data[head] = {left, right};
    head = (head + 1U) % kFifoFrames;
    ++count;
    return true;
  }
  bool Pop(Frame* frame) {
    if (frame == nullptr || count == 0U) return false;
    *frame = data[tail];
    tail = (tail + 1U) % kFifoFrames;
    --count;
    return true;
  }
};

struct BeadsState {
  bool allocated = false;
  bool active = false;
  bool initialized = false;
  std::uint32_t id = 0U;
  beads::Processor processor;
  alignas(32) std::uint8_t delay1[512U * 1024U] = {};
  alignas(32) std::uint8_t delay2[256U * 1024U] = {};
  std::uint16_t reverb[32768U] = {};
  beads::FloatFrame input[kBeadsBlockFrames] = {};
  beads::FloatFrame output[kBeadsBlockFrames] = {};
  stmlib::GateFlags gates[kBeadsBlockFrames] = {};
  bool freeze[kBeadsBlockFrames] = {};
  beads::FloatFrame fifo[256U] = {};
  std::size_t head = 0U;
  std::size_t tail = 0U;
  std::size_t count = 0U;
  std::size_t fill = 0U;
  int media = -1;
  double down_phase = 0.0;
  double up_phase = 0.0;
  float external_rate = 48000.0f;
  float native_rate = 48000.0f;
  beads::FloatFrame previous_input = {};
  beads::FloatFrame previous_output = {};
  beads::FloatFrame current_output = {};
  bool pending_trigger = false;
  bool previous_gate = false;
  bool block_seed = false;

  bool Init(std::uint32_t instance_id) {
    allocated = true;
    active = false;
    initialized = false;
    id = instance_id;
    std::memset(delay1, 0, sizeof(delay1));
    std::memset(delay2, 0, sizeof(delay2));
    std::memset(reverb, 0, sizeof(reverb));
    std::uint8_t* buffers[] = {delay1, delay1 + 256U * 1024U, delay2};
    stmlib::Random::Seed(0x50454152U);
    processor.Init(buffers, reverb);
    media = beads::Processor::MEDIA_DIGITAL;
    processor.Configure(static_cast<beads::Processor::Media>(media), false);
    native_rate = processor.sample_rate();
    external_rate = static_cast<float>(GOHO_RACK_011_SAMPLE_RATE);
    ResetStream();
    initialized = true;
    return true;
  }

  void ResetStream() {
    head = tail = count = fill = 0U;
    down_phase = up_phase = 0.0;
    previous_input.l = previous_input.r = 0.0f;
    previous_output.l = previous_output.r = 0.0f;
    current_output.l = current_output.r = 0.0f;
    pending_trigger = previous_gate = block_seed = false;
    for (std::size_t i = 0U; i < kBeadsBlockFrames; ++i) {
      input[i].l = input[i].r = 0.0f;
      output[i].l = output[i].r = 0.0f;
      gates[i] = stmlib::GATE_FLAG_LOW;
      freeze[i] = false;
    }
    beads::FloatFrame silence;
    silence.l = silence.r = 0.0f;
    for (std::size_t i = 0U; i < 24U; ++i) Push(silence);
  }

  bool Push(const beads::FloatFrame& frame) {
    if (count == 256U) return false;
    fifo[head] = frame;
    head = (head + 1U) % 256U;
    ++count;
    return true;
  }

  beads::FloatFrame Pop() {
    beads::FloatFrame frame;
    frame.l = frame.r = 0.0f;
    if (count != 0U) {
      frame = fifo[tail];
      tail = (tail + 1U) % 256U;
      --count;
    }
    return frame;
  }
};

struct ModuleConfig {
  std::uint32_t id = 0U;
  std::uint32_t type = 0U;
  std::uint32_t parameter_count = 0U;
  float parameters[GOHO_RACK_011_MAX_PARAMETERS] = {};
  std::int32_t state_slot = -1;
};

struct AudioEdge {
  std::uint32_t source_id = 0U;
  std::uint32_t source_port = 0U;
  std::uint32_t destination_id = 0U;
  std::uint32_t destination_port = 0U;
  std::uint32_t signal_kind = GOHO_RACK_011_SIGNAL_AUDIO;
  bool destination_is_master = false;
};

struct CustomNodeSpec {
  std::uint32_t id = 0U;
  std::uint32_t type = GOHO_RACK_011_CUSTOM_AUDIO_INPUT;
  std::uint32_t parameter_count = 0U;
  float parameters[kCustomInputs] = {};
};

struct CustomEdgeSpec {
  std::uint32_t source_id = 0U;
  std::uint32_t source_port = 0U;
  std::uint32_t destination_id = 0U;
  std::uint32_t destination_port = 0U;
};

struct CustomGraphDraft {
  std::uint32_t instance_id = 0U;
  CustomNodeSpec nodes[kCustomNodes] = {};
  CustomEdgeSpec edges[kCustomEdges] = {};
  std::size_t node_count = 0U;
  std::size_t edge_count = 0U;
};

struct PatchDraft {
  ModuleConfig modules[GOHO_RACK_011_MAX_MODULES] = {};
  AudioEdge edges[GOHO_RACK_011_MAX_AUDIO_EDGES] = {};
  CustomGraphDraft custom_graphs[GOHO_RACK_011_MAX_MODULES] = {};
  std::size_t module_count = 0U;
  std::size_t edge_count = 0U;
  std::size_t custom_graph_count = 0U;
  float master_gain = 0.5f;
};

struct CustomCompiledNode {
  std::uint32_t id = 0U;
  std::uint32_t type = 0U;
  float parameters[kCustomInputs] = {};
  std::size_t input_count = 0U;
  std::uint8_t input_source[kCustomInputs] = {};
  std::uint8_t input_port[kCustomInputs] = {};
  goho::dsp::filter::Biquad filter;
  goho::dsp::oscillator::SineOscillator oscillator;
};

struct CustomRuntime {
  std::uint32_t instance_id = 0U;
  CustomCompiledNode nodes[kCustomNodes] = {};
  std::uint16_t reverb_buffer[kReverbSamples] = {};
  goho::dsp::effects::Reverb reverb;
  float values[kCustomNodes] = {};
  std::size_t node_count = 0U;
  std::uint8_t output_index = 0U;
};

struct CompiledEdge {
  std::uint8_t source_index = 0U;
  std::uint8_t source_port = 0U;
  std::uint8_t destination_index = 0U;
  std::uint8_t destination_port = 0U;
  std::uint8_t master_port = 0U;
  std::uint8_t signal_kind = GOHO_RACK_011_SIGNAL_AUDIO;
  bool destination_is_master = false;
};

struct ModuleState {
  bool allocated = false;
  bool active = false;
  bool initialized = false;
  bool pending_trigger = false;
  std::uint32_t id = 0U;
  std::uint32_t type = 0U;
  std::int32_t beads_slot = -1;
  float input[2][GOHO_RACK_011_MAX_FRAMES] = {};
  float output[2][GOHO_RACK_011_MAX_FRAMES] = {};
  float cv_input[8][GOHO_RACK_011_MAX_FRAMES] = {};
  float cv_output[8][GOHO_RACK_011_MAX_FRAMES] = {};
  float gate_input[8][GOHO_RACK_011_MAX_FRAMES] = {};
  float gate_output[8][GOHO_RACK_011_MAX_FRAMES] = {};
  bool cv_connected[8] = {};
  bool gate_connected[8] = {};
  bool previous_gate_input[8] = {};

  plaits::Voice plaits_voice;
  alignas(32) std::uint8_t plaits_workspace[kVoiceWorkspaceBytes] = {};

  rings::Part rings_part;
  rings::Strummer rings_strummer;
  std::uint16_t rings_reverb_buffer[32768] = {};
  rings::ResonatorModel rings_model = rings::RESONATOR_MODEL_MODAL;
  std::int32_t rings_polyphony = 1;

  clouds::GranularProcessor clouds_processor;
  alignas(32) std::uint8_t clouds_large[kCloudsLargeBytes] = {};
  alignas(32) std::uint8_t clouds_small[kCloudsSmallBytes] = {};
  clouds::ShortFrame clouds_input[kCloudsBlockFrames] = {};
  clouds::ShortFrame clouds_output[kCloudsBlockFrames] = {};
  std::size_t clouds_fill = 0U;
  std::int64_t down_input_index = -1;
  std::int64_t down_next_half = 0;
  float down_previous_left = 0.0f;
  float down_previous_right = 0.0f;
  std::int64_t up_output_index = -1;
  std::int64_t up_next_thirds = 0;
  Frame up_previous = {};
  FrameFifo clouds_fifo;

  warps::Modulator warps_modulator;
  warps::ShortFrame warps_input[kWarpsBlockFrames] = {};
  warps::ShortFrame warps_output[kWarpsBlockFrames] = {};
  std::size_t warps_fill = 0U;
  FrameFifo warps_fifo;

  marbles::RandomGenerator random_generator;
  marbles::RandomStream random_stream;
  marbles::TGenerator marbles_t;
  marbles::XYGenerator marbles_xy;
  float marbles_ramp[4][GOHO_RACK_011_MAX_FRAMES] = {};
  stmlib::GateFlags marbles_t_clock[GOHO_RACK_011_MAX_FRAMES] = {};
  stmlib::GateFlags marbles_x_clock[GOHO_RACK_011_MAX_FRAMES] = {};
  bool marbles_t_gates[GOHO_RACK_011_MAX_FRAMES * 2U] = {};
  float marbles_voltages[GOHO_RACK_011_MAX_FRAMES * 4U] = {};
  bool marbles_initialized = false;

  bool Init(std::uint32_t instance_id, std::uint32_t module_type) {
    allocated = true;
    active = false;
    initialized = false;
    pending_trigger = false;
    beads_slot = -1;
    id = instance_id;
    type = module_type;
    std::memset(input, 0, sizeof(input));
    std::memset(output, 0, sizeof(output));
    std::memset(cv_input, 0, sizeof(cv_input));
    std::memset(cv_output, 0, sizeof(cv_output));
    std::memset(gate_input, 0, sizeof(gate_input));
    std::memset(gate_output, 0, sizeof(gate_output));
    std::memset(cv_connected, 0, sizeof(cv_connected));
    std::memset(gate_connected, 0, sizeof(gate_connected));
    std::memset(previous_gate_input, 0, sizeof(previous_gate_input));

    if (type == GOHO_RACK_011_MODULE_PLAITS) {
      stmlib::BufferAllocator allocator(plaits_workspace,
                                        sizeof(plaits_workspace));
      plaits_voice.Init(&allocator);
      initialized = allocator.free() < sizeof(plaits_workspace);
    } else if (type == GOHO_RACK_011_MODULE_RINGS) {
      rings_part.Init(rings_reverb_buffer);
      rings_strummer.Init(0.01f,
          rings::kSampleRate / static_cast<float>(kRingsBlockFrames));
      rings_model = rings::RESONATOR_MODEL_MODAL;
      rings_polyphony = 1;
      initialized = true;
    } else if (type == GOHO_RACK_011_MODULE_CLOUDS) {
      std::memset(clouds_large, 0, sizeof(clouds_large));
      std::memset(clouds_small, 0, sizeof(clouds_small));
      clouds_processor.Init(clouds_large, sizeof(clouds_large),
                            clouds_small, sizeof(clouds_small));
      clouds_processor.set_quality(0);
      clouds_processor.set_bypass(false);
      clouds_processor.set_silence(false);
      clouds_processor.set_playback_mode(clouds::PLAYBACK_MODE_GRANULAR);
      clouds::Parameters* p = clouds_processor.mutable_parameters();
      p->position = 0.5f;
      p->size = 0.5f;
      p->pitch = 0.0f;
      p->density = 0.5f;
      p->texture = 0.5f;
      p->dry_wet = 1.0f;
      p->stereo_spread = 0.5f;
      p->feedback = 0.0f;
      p->reverb = 0.0f;
      p->freeze = false;
      p->trigger = false;
      p->gate = false;
      p->granular.overlap = 0.0f;
      p->granular.window_shape = 0.5f;
      p->granular.stereo_spread = 0.5f;
      p->granular.use_deterministic_seed = false;
      p->spectral.quantization = 0.5f;
      p->spectral.refresh_rate = 0.5f;
      p->spectral.phase_randomization = 0.0f;
      p->spectral.warp = 0.5f;
      clouds_processor.Prepare();
      clouds_fill = 0U;
      down_input_index = -1;
      down_next_half = 0;
      down_previous_left = down_previous_right = 0.0f;
      up_output_index = -1;
      up_next_thirds = 0;
      up_previous = {};
      clouds_fifo.Clear();
      for (std::size_t i = 0U; i < 128U; ++i)
        clouds_fifo.Push(0.0f, 0.0f);
      initialized = true;
    } else if (type == GOHO_RACK_011_MODULE_WARPS) {
      warps_modulator.Init(static_cast<float>(GOHO_RACK_011_SAMPLE_RATE));
      warps::Parameters* p = warps_modulator.mutable_parameters();
      p->channel_drive[0] = 0.0f;
      p->channel_drive[1] = 0.0f;
      p->modulation_algorithm = 0.0f;
      p->modulation_parameter = 0.5f;
      p->frequency_shift_pot = 0.5f;
      p->frequency_shift_cv = 0.0f;
      p->phase_shift = 0.0f;
      p->note = 48.0f;
      p->carrier_shape = 0;
      warps_fill = 0U;
      warps_fifo.Clear();
      for (std::size_t i = 0U; i < 2U; ++i)
        warps_fifo.Push(0.0f, 0.0f);
      initialized = true;
    } else if (type == GOHO_RACK_011_MODULE_CUSTOM) {
      initialized = true;
    } else if (type == GOHO_RACK_011_MODULE_BEADS) {
      initialized = true;
    } else if (type == GOHO_RACK_011_MODULE_MARBLES) {
      random_generator.Init(instance_id ^ 0x4d415242U);
      random_stream.Init(&random_generator);
      marbles_t.Init(&random_stream, static_cast<float>(GOHO_RACK_011_SAMPLE_RATE));
      marbles_xy.Init(&random_stream, static_cast<float>(GOHO_RACK_011_SAMPLE_RATE));
      static const float preset_voltage[6][12] = {
        {0.0000f,0.0833f,0.1667f,0.2500f,0.3333f,0.4167f,0.5000f,0.5833f,0.6667f,0.7500f,0.8333f,0.9167f},
        {0.0000f,0.0833f,0.1667f,0.2500f,0.3333f,0.4167f,0.5000f,0.5833f,0.6667f,0.7500f,0.8333f,0.9167f},
        {0.0000f,0.0833f,0.1667f,0.2500f,0.3333f,0.4167f,0.5000f,0.5833f,0.6667f,0.7500f,0.8333f,0.9167f},
        {0.0000f,0.1275f,0.2625f,0.4600f,0.5883f,0.7067f,0.8817f,0,0,0,0,0},
        {0.0000f,0.0752f,0.1699f,0.2630f,0.3219f,0.4150f,0.4918f,0.5850f,0.6601f,0.7549f,0.8479f,0.9069f},
        {0.0000f,0.0752f,0.1699f,0.2630f,0.3219f,0.4150f,0.4918f,0.5850f,0.6601f,0.7549f,0.8479f,0.9069f},
      };
      static const std::uint8_t preset_weight[6][12] = {
        {255,16,96,24,128,64,8,192,16,96,24,128},
        {255,16,96,128,8,64,4,192,96,16,128,16},
        {255,4,96,4,4,140,4,192,4,96,4,4},
        {255,128,32,8,192,64,16,0,0,0,0,0},
        {255,128,4,4,128,64,4,192,64,4,4,64},
        {255,4,128,64,4,128,4,192,4,64,128,4},
      };
      static const int preset_degrees[6] = {12,12,12,7,12,12};
      for (int preset = 0; preset < 6; ++preset) {
        marbles::Scale scale;
        scale.base_interval = 1.0f;
        scale.num_degrees = preset_degrees[preset];
        for (int degree = 0; degree < scale.num_degrees; ++degree) {
          scale.degree[degree].voltage = preset_voltage[preset][degree];
          scale.degree[degree].weight = preset_weight[preset][degree];
        }
        marbles_xy.LoadScale(preset, scale);
      }
      marbles_initialized = true;
      initialized = true;
    }
    return initialized;
  }

  static std::int16_t ToShort(float value) {
    if (!std::isfinite(value)) return 0;
    value = std::max(-1.0f, std::min(0.999969f, value));
    return static_cast<std::int16_t>(value * 32768.0f);
  }

  void ProcessPlaits(const ModuleConfig& config, std::size_t frames) {
    std::size_t offset = 0U;
    while (offset < frames) {
      const std::size_t count = std::min<std::size_t>(
          plaits::kMaxBlockSize, frames - offset);
      plaits::Patch patch = {};
      patch.engine = static_cast<int>(config.parameters[0]);
      const std::size_t end = offset + count;
      const float note_cv = cv_connected[6] ? cv_input[6][offset] : 0.0f;
      const float fm_cv = cv_connected[2] ? cv_input[2][offset] : 0.0f;
      patch.note = std::max(0.0f, std::min(127.0f,
          config.parameters[1] + note_cv * 60.0f));
      patch.harmonics = config.parameters[2];
      patch.timbre = config.parameters[3];
      patch.morph = config.parameters[4];
      patch.frequency_modulation_amount = config.parameters[5];
      patch.timbre_modulation_amount = config.parameters[7];
      patch.morph_modulation_amount = config.parameters[8];
      patch.decay = 0.5f;
      patch.lpg_colour = 0.0f;
      plaits::Modulations modulations = {};
      modulations.frequency = fm_cv;
      modulations.harmonics = cv_connected[4] ? cv_input[4][offset] * config.parameters[6] : 0.0f;
      modulations.timbre = cv_connected[1] ? cv_input[1][offset] : 0.0f;
      modulations.morph = cv_connected[3] ? cv_input[3][offset] : 0.0f;
      modulations.trigger = gate_input[0][offset] > 0.5f ? 1.0f : 0.0f;
      modulations.level = cv_connected[5] ? std::max(0.0f, std::min(1.0f,
          0.5f + cv_input[5][offset] * 0.5f)) : 1.0f;
      modulations.frequency_patched = cv_connected[2];
      modulations.timbre_patched = cv_connected[1];
      modulations.morph_patched = cv_connected[3];
      modulations.trigger_patched = gate_connected[0];
      modulations.level_patched = cv_connected[5];
      if (cv_connected[0]) {
        patch.engine = std::max(0, std::min(23,
            static_cast<int>(cv_input[0][offset] * 23.0f + 0.5f)));
      }
      plaits::Voice::Frame generated[plaits::kMaxBlockSize] = {};
      plaits_voice.Render(patch, modulations, generated, count);
      for (std::size_t i = 0U; i < count; ++i) {
        output[0][offset + i] = generated[i].out / 32768.0f;
        output[1][offset + i] = generated[i].aux / 32768.0f;
      }
      offset = end;
    }
  }

  void ProcessMarbles(const ModuleConfig& config, std::size_t frames) {
    if (!marbles_initialized) return;
    const bool t_external = gate_connected[0];
    const bool x_external = gate_connected[1];
    for (std::size_t i = 0; i < frames; ++i) {
      const bool t_high = gate_input[0][i] > 0.5f;
      const bool x_high = gate_input[1][i] > 0.5f;
      marbles_t_clock[i] = stmlib::ExtractGateFlags(previous_gate_input[0], t_high);
      marbles_x_clock[i] = stmlib::ExtractGateFlags(previous_gate_input[1], x_high);
      previous_gate_input[0] = t_high;
      previous_gate_input[1] = x_high;
    }
    const float t_rate = (config.parameters[2] - 0.5f) * 96.0f;
    marbles_t.set_model(static_cast<marbles::TGeneratorModel>(
        static_cast<int>(config.parameters[0])));
    marbles_t.set_range(static_cast<marbles::TGeneratorRange>(
        static_cast<int>(config.parameters[1])));
    marbles_t.set_rate(t_rate);
    marbles_t.set_bias(config.parameters[3]);
    marbles_t.set_jitter(config.parameters[4]);
    marbles_t.set_deja_vu(config.parameters[5]);
    marbles_t.set_length(8);
    marbles_t.set_pulse_width_mean(config.parameters[6]);
    marbles_t.set_pulse_width_std(config.parameters[7]);
    marbles::Ramps ramps = {};
    ramps.master = marbles_ramp[0];
    ramps.external = marbles_ramp[1];
    ramps.slave[0] = marbles_ramp[2];
    ramps.slave[1] = marbles_ramp[3];
    bool reset = false;
    marbles_t.Process(t_external, &reset, marbles_t_clock, ramps,
        marbles_t_gates, frames);

    static const marbles::Ratio y_ratios[] = {
      {1,64}, {1,48}, {1,32}, {1,24}, {1,16}, {1,12},
      {1,8}, {1,6}, {1,4}, {1,3}, {1,2}, {1,1},
    };
    marbles::GroupSettings x = {};
    x.control_mode = static_cast<marbles::ControlMode>(
        static_cast<int>(config.parameters[8]));
    x.voltage_range = static_cast<marbles::VoltageRange>(
        static_cast<int>(config.parameters[9]));
    x.register_mode = false;
    x.register_value = 0.0f;
    x.spread = config.parameters[10];
    x.bias = config.parameters[11];
    x.steps = config.parameters[12];
    x.deja_vu = config.parameters[5];
    x.length = 8;
    x.ratio.p = 1; x.ratio.q = 1;
    x.scale_index = static_cast<int>(config.parameters[18]);
    marbles::GroupSettings y = {};
    y.control_mode = marbles::CONTROL_MODE_IDENTICAL;
    y.voltage_range = static_cast<marbles::VoltageRange>(
        static_cast<int>(config.parameters[13]));
    y.register_mode = false;
    y.register_value = 0.0f;
    y.spread = config.parameters[14];
    y.bias = config.parameters[15];
    y.steps = config.parameters[16];
    y.deja_vu = 0.0f;
    y.length = 1;
    const int divider = std::max(0, std::min(11,
        static_cast<int>(config.parameters[17] * 11.0f + 0.5f)));
    y.ratio = y_ratios[divider];
    y.scale_index = x.scale_index;
    const marbles::ClockSource source = x_external
        ? marbles::CLOCK_SOURCE_EXTERNAL
        : marbles::CLOCK_SOURCE_INTERNAL_T1_T2_T3;
    marbles_xy.Process(source, x, y, nullptr, marbles_x_clock, ramps,
        marbles_voltages, frames);
    for (std::size_t i = 0; i < frames; ++i) {
      cv_output[0][i] = std::max(-1.0f, std::min(1.0f, marbles_voltages[i] / 5.0f));
      cv_output[1][i] = std::max(-1.0f, std::min(1.0f, marbles_voltages[frames + i] / 5.0f));
      cv_output[2][i] = std::max(-1.0f, std::min(1.0f, marbles_voltages[2U * frames + i] / 5.0f));
      cv_output[3][i] = std::max(-1.0f, std::min(1.0f, marbles_voltages[3U * frames + i] / 5.0f));
      gate_output[0][i] = marbles_t_gates[2U * i] ? 1.0f : 0.0f;
      gate_output[1][i] = marbles_ramp[0][i] < 0.5f ? 1.0f : 0.0f;
      gate_output[2][i] = marbles_t_gates[2U * i + 1U] ? 1.0f : 0.0f;
    }
  }

  void ProcessRings(const ModuleConfig& config, std::size_t frames) {
    const auto model = static_cast<rings::ResonatorModel>(
        static_cast<int>(config.parameters[0]));
    if (model != rings_model) {
      rings_part.set_model(model);
      rings_model = model;
    }
    const std::int32_t polyphony = static_cast<std::int32_t>(config.parameters[1]);
    if (polyphony != rings_polyphony) {
      rings_part.set_polyphony(polyphony);
      rings_polyphony = polyphony;
    }
    rings::Patch patch = {};
    const float cv_frequency = MeanSignal(cv_input[0], frames, cv_connected[0]);
    const float cv_structure = MeanSignal(cv_input[1], frames, cv_connected[1]);
    const float cv_brightness = MeanSignal(cv_input[2], frames, cv_connected[2]);
    const float cv_damping = MeanSignal(cv_input[3], frames, cv_connected[3]);
    const float cv_position = MeanSignal(cv_input[4], frames, cv_connected[4]);
    const float cv_v_oct = MeanSignal(cv_input[5], frames, cv_connected[5]);
    patch.structure = ClampUnit(config.parameters[3] + cv_structure * config.parameters[9]);
    patch.brightness = ClampUnit(config.parameters[4] + cv_brightness * config.parameters[10]);
    patch.damping = ClampUnit(config.parameters[5] + cv_damping * config.parameters[11]);
    patch.position = ClampUnit(config.parameters[6] + cv_position * config.parameters[12]);
    std::size_t offset = 0U;
    bool strum = pending_trigger;
    for (std::size_t i = 0U; i < frames; ++i) {
      const bool high = gate_input[0][i] > 0.5f;
      strum = strum || (high && !previous_gate_input[0]);
      previous_gate_input[0] = high;
    }
    const bool internal_exciter = config.parameters[7] >= 0.5f;
    while (offset < frames) {
      const std::size_t count = std::min<std::size_t>(
          kRingsBlockFrames, frames - offset);
      rings::PerformanceState performance = {};
      performance.strum = strum;
      performance.internal_exciter = internal_exciter;
      performance.internal_strum = false;
      performance.internal_note = true;
      performance.tonic = 12.0f;
      performance.note = std::max(0.0f, std::min(127.0f,
          config.parameters[2] + cv_frequency * config.parameters[8] * 60.0f +
              cv_v_oct * 60.0f)) - 12.0f;
      performance.fm = 0.0f;
      performance.chord = static_cast<std::int32_t>(ClampUnit(
          patch.structure) * static_cast<float>(rings::kNumChords - 1) + 0.5f);
      rings_strummer.Process(input[0] + offset, count, &performance);
      rings_part.Process(performance, patch, input[0] + offset,
          output[0] + offset, output[1] + offset, count);
      strum = false;
      offset += count;
    }
    pending_trigger = false;
  }

  static float ClampUnit(float value) {
    return std::max(0.0f, std::min(1.0f, value));
  }

  static float MeanSignal(const float* values, std::size_t frames, bool connected) {
    if (!connected || frames == 0U) return 0.0f;
    float sum = 0.0f;
    for (std::size_t i = 0U; i < frames; ++i) sum += values[i];
    return sum / static_cast<float>(frames);
  }

  void SetCloudsParameters(const ModuleConfig& config) {
    clouds_processor.set_playback_mode(static_cast<clouds::PlaybackMode>(
        static_cast<int>(config.parameters[0])));
    clouds::Parameters* p = clouds_processor.mutable_parameters();
    p->position = config.parameters[1];
    p->size = config.parameters[2];
    p->pitch = config.parameters[3];
    p->density = config.parameters[4];
    p->texture = config.parameters[5];
    p->dry_wet = config.parameters[6];
    p->freeze = config.parameters[7] >= 0.5f;
    p->feedback = config.parameters[8];
    p->reverb = config.parameters[9];
    p->stereo_spread = config.parameters[10];
    p->granular.stereo_spread = config.parameters[10];
    p->trigger = pending_trigger;
    p->gate = p->freeze;
  }

  void PushCloudsNativeInput(float left, float right) {
    clouds_input[clouds_fill++] = {ToShort(left), ToShort(right)};
    if (clouds_fill != kCloudsBlockFrames) return;
    SetCloudsParameters(current_clouds_config_);
    clouds_processor.Prepare();
    clouds_processor.Process(clouds_input, clouds_output, kCloudsBlockFrames);
    pending_trigger = false;
    clouds_fill = 0U;
    for (std::size_t i = 0U; i < kCloudsBlockFrames; ++i)
      PushCloudsNativeOutput(clouds_output[i].l / 32768.0f,
                             clouds_output[i].r / 32768.0f);
  }

  void PushCloudsNativeOutput(float left, float right) {
    ++up_output_index;
    while (up_next_thirds <= 3 * up_output_index) {
      const float alpha = up_output_index == 0 ? 0.0f :
          static_cast<float>(up_next_thirds - 3 * (up_output_index - 1)) / 3.0f;
      const float out_left = up_previous.left +
          alpha * (left - up_previous.left);
      const float out_right = up_previous.right +
          alpha * (right - up_previous.right);
      clouds_fifo.Push(out_left, out_right);
      up_next_thirds += 2;
    }
    up_previous = {left, right};
  }

  // The original processor remains at 32 kHz; this streaming rational linear
  // adapter preserves its time constants while presenting the Rack's 48 kHz.
  void ProcessClouds(const ModuleConfig& config, std::size_t frames,
                     bool duplicate_mono_input) {
    ModuleConfig effective = config;
    effective.parameters[1] = ClampUnit(config.parameters[1] + MeanSignal(cv_input[0], frames, cv_connected[0]) * 0.5f);
    effective.parameters[2] = ClampUnit(config.parameters[2] + MeanSignal(cv_input[1], frames, cv_connected[1]) * 0.5f);
    effective.parameters[3] = std::max(-48.0f, std::min(48.0f,
        config.parameters[3] + MeanSignal(cv_input[2], frames, cv_connected[2]) * 60.0f));
    effective.parameters[6] = ClampUnit(config.parameters[6] + MeanSignal(cv_input[3], frames, cv_connected[3]) * 0.5f);
    effective.parameters[4] = ClampUnit(config.parameters[4] + MeanSignal(cv_input[4], frames, cv_connected[4]) * 0.5f);
    effective.parameters[5] = ClampUnit(config.parameters[5] + MeanSignal(cv_input[5], frames, cv_connected[5]) * 0.5f);
    bool freeze_gate = false;
    bool trigger_edge = false;
    for (std::size_t i = 0U; i < frames; ++i) {
      const bool freeze_high = gate_input[0][i] > 0.5f;
      const bool trigger_high = gate_input[1][i] > 0.5f;
      freeze_gate = freeze_gate || freeze_high;
      trigger_edge = trigger_edge || (trigger_high && !previous_gate_input[1]);
      previous_gate_input[1] = trigger_high;
    }
    effective.parameters[7] = (config.parameters[7] >= 0.5f || freeze_gate) ? 1.0f : 0.0f;
    pending_trigger = pending_trigger || trigger_edge;
    current_clouds_config_ = effective;
    SetCloudsParameters(effective);
    if (duplicate_mono_input) {
      const bool left_connected = clouds_input_connected_[0];
      for (std::size_t i = 0U; i < frames; ++i) {
        if (left_connected) input[1][i] = input[0][i];
        else input[0][i] = input[1][i];
      }
    }
    for (std::size_t i = 0U; i < frames; ++i) {
      const float left = input[0][i];
      const float right = input[1][i];
      ++down_input_index;
      while (down_next_half <= 2 * down_input_index) {
        const float alpha = down_input_index == 0 ? 0.0f :
            static_cast<float>(down_next_half - 2 * (down_input_index - 1)) * 0.5f;
        const float native_left = down_previous_left +
            alpha * (left - down_previous_left);
        const float native_right = down_previous_right +
            alpha * (right - down_previous_right);
        PushCloudsNativeInput(native_left, native_right);
        down_next_half += 3;
      }
      down_previous_left = left;
      down_previous_right = right;
    }
    for (std::size_t i = 0U; i < frames; ++i) {
      Frame frame = {};
      clouds_fifo.Pop(&frame);
      output[0][i] = frame.left;
      output[1][i] = frame.right;
    }
  }

  void ProcessWarpsChunk(const ModuleConfig& config, std::size_t count) {
    warps::Parameters* p = warps_modulator.mutable_parameters();
    p->modulation_algorithm = config.parameters[0];
    p->modulation_parameter = config.parameters[1];
    p->channel_drive[0] = config.parameters[2];
    p->channel_drive[1] = config.parameters[3];
    p->carrier_shape = static_cast<int32_t>(config.parameters[4]);
    p->note = config.parameters[5];
    warps_modulator.Process(warps_input, warps_output, count);
    for (std::size_t i = 0U; i < count; ++i)
      warps_fifo.Push(warps_output[i].l / 32768.0f,
                      warps_output[i].r / 32768.0f);
    warps_fill = 0U;
  }

  void ProcessWarps(const ModuleConfig& config, std::size_t frames) {
    ModuleConfig effective = config;
    effective.parameters[2] = ClampUnit(config.parameters[2] + MeanSignal(cv_input[0], frames, cv_connected[0]) * 0.5f);
    effective.parameters[3] = ClampUnit(config.parameters[3] + MeanSignal(cv_input[1], frames, cv_connected[1]) * 0.5f);
    effective.parameters[0] = ClampUnit(config.parameters[0] + MeanSignal(cv_input[2], frames, cv_connected[2]) * 0.5f);
    effective.parameters[1] = ClampUnit(config.parameters[1] + MeanSignal(cv_input[3], frames, cv_connected[3]) * 0.5f);
    for (std::size_t i = 0U; i < frames; ++i) {
      warps_input[warps_fill++] = {
          ToShort(input[0][i]), ToShort(input[1][i])};
      if (warps_fill == kWarpsBlockFrames)
        ProcessWarpsChunk(effective, kWarpsBlockFrames);
    }
    const std::size_t aligned = warps_fill - (warps_fill % 3U);
    if (aligned > 0U) {
      const std::size_t remainder = warps_fill - aligned;
      warps::ShortFrame tail[2] = {};
      for (std::size_t i = 0U; i < remainder; ++i)
        tail[i] = warps_input[aligned + i];
      ProcessWarpsChunk(effective, aligned);
      for (std::size_t i = 0U; i < remainder; ++i) warps_input[i] = tail[i];
      warps_fill = remainder;
    }
    for (std::size_t i = 0U; i < frames; ++i) {
      Frame frame = {};
      warps_fifo.Pop(&frame);
      output[0][i] = frame.left;
      output[1][i] = frame.right;
    }
  }

  ModuleConfig current_clouds_config_ = {};
  bool clouds_input_connected_[2] = {};
};

struct PatchPlan {
  ModuleConfig modules[GOHO_RACK_011_MAX_MODULES] = {};
  CompiledEdge edges[GOHO_RACK_011_MAX_AUDIO_EDGES] = {};
  std::uint8_t order[GOHO_RACK_011_MAX_MODULES] = {};
  CustomRuntime customs[GOHO_RACK_011_MAX_MODULES] = {};
  std::size_t custom_count = 0U;
  std::size_t module_count = 0U;
  std::size_t edge_count = 0U;
  std::uint32_t revision = 1U;
  float master_gain = 0.5f;
  bool master_connected[2] = {};
  std::uint8_t input_connections[GOHO_RACK_011_MAX_MODULES][2] = {};
  bool cv_input_connected[GOHO_RACK_011_MAX_MODULES][8] = {};
  bool gate_input_connected[GOHO_RACK_011_MAX_MODULES][8] = {};
};

bool IsFiniteRange(float value, float minimum, float maximum) {
  return std::isfinite(value) && value >= minimum && value <= maximum;
}

template <typename Reverb>
auto ConfigureOptionalReverbShape(Reverb& reverb, float density,
                                  float diffusion, int)
    -> decltype(reverb.set_density(density),
                reverb.set_diffusion(diffusion), void()) {
  reverb.set_density(density);
  reverb.set_diffusion(diffusion);
}

template <typename Reverb>
void ConfigureOptionalReverbShape(Reverb&, float, float, long) {
  // Older GOHO reverb adapters exposed these controls; newer ones may not.
}

std::uint32_t ExpectedParameterCount(std::uint32_t type) {
  switch (type) {
    case GOHO_RACK_011_MODULE_PLAITS: return 9U;
    case GOHO_RACK_011_MODULE_RINGS: return 13U;
    case GOHO_RACK_011_MODULE_CLOUDS: return 11U;
    case GOHO_RACK_011_MODULE_WARPS: return 6U;
    case GOHO_RACK_011_MODULE_CUSTOM: return 0U;
    case GOHO_RACK_011_MODULE_BEADS: return 14U;
    case GOHO_RACK_011_MODULE_MARBLES: return 19U;
    default: return UINT32_MAX;
  }
}

bool ValidateModule(const ModuleConfig& module) {
  if (module.id == 0U || module.parameter_count != ExpectedParameterCount(module.type))
    return false;
  for (std::uint32_t i = 0U; i < module.parameter_count; ++i)
    if (!std::isfinite(module.parameters[i])) return false;
  const float* p = module.parameters;
  switch (module.type) {
    case GOHO_RACK_011_MODULE_CLOUDS:
      return IsFiniteRange(p[0], 0.0f, 3.0f) && std::floor(p[0]) == p[0] &&
          IsFiniteRange(p[1], 0.0f, 1.0f) &&
          IsFiniteRange(p[2], 0.0f, 1.0f) &&
          IsFiniteRange(p[3], -48.0f, 48.0f) &&
          IsFiniteRange(p[4], 0.0f, 1.0f) &&
          IsFiniteRange(p[5], 0.0f, 1.0f) &&
          IsFiniteRange(p[6], 0.0f, 1.0f) &&
          (p[7] == 0.0f || p[7] == 1.0f) &&
          IsFiniteRange(p[8], 0.0f, 1.0f) &&
          IsFiniteRange(p[9], 0.0f, 1.0f) &&
          IsFiniteRange(p[10], 0.0f, 1.0f);
    case GOHO_RACK_011_MODULE_WARPS:
      return IsFiniteRange(p[0], 0.0f, 1.0f) &&
          IsFiniteRange(p[1], 0.0f, 1.0f) &&
          IsFiniteRange(p[2], 0.0f, 1.0f) &&
          IsFiniteRange(p[3], 0.0f, 1.0f) &&
          IsFiniteRange(p[4], 0.0f, 3.0f) && std::floor(p[4]) == p[4] &&
          IsFiniteRange(p[5], 0.0f, 120.0f);
    case GOHO_RACK_011_MODULE_BEADS:
      for (std::size_t i = 0U; i < 8U; ++i) {
        if (i == 2U) continue;
        if (!IsFiniteRange(p[i], 0.0f, 1.0f)) return false;
      }
      if (!IsFiniteRange(p[2], -48.0f, 48.0f)) return false;
      for (std::size_t i = 8U; i < 12U; ++i)
        if (!IsFiniteRange(p[i], -1.0f, 1.0f)) return false;
      return IsFiniteRange(p[12], 0.0f, 3.0f) && std::floor(p[12]) == p[12] &&
          (p[13] == 0.0f || p[13] == 1.0f);
    case GOHO_RACK_011_MODULE_PLAITS:
      return IsFiniteRange(p[0], 0.0f, 23.0f) && std::floor(p[0]) == p[0] &&
          IsFiniteRange(p[1], 0.0f, 127.0f) &&
          IsFiniteRange(p[2], 0.0f, 1.0f) && IsFiniteRange(p[3], 0.0f, 1.0f) &&
          IsFiniteRange(p[4], 0.0f, 1.0f) && IsFiniteRange(p[5], -1.0f, 1.0f) &&
          IsFiniteRange(p[6], -1.0f, 1.0f) && IsFiniteRange(p[7], -1.0f, 1.0f) &&
          IsFiniteRange(p[8], -1.0f, 1.0f);
    case GOHO_RACK_011_MODULE_RINGS:
      return IsFiniteRange(p[0], 0.0f, 5.0f) && std::floor(p[0]) == p[0] &&
          IsFiniteRange(p[1], 1.0f, 4.0f) && std::floor(p[1]) == p[1] &&
          IsFiniteRange(p[2], 0.0f, 127.0f) && IsFiniteRange(p[3], 0.0f, 1.0f) &&
          IsFiniteRange(p[4], 0.0f, 1.0f) && IsFiniteRange(p[5], 0.0f, 1.0f) &&
          IsFiniteRange(p[6], 0.0f, 1.0f) && (p[7] == 0.0f || p[7] == 1.0f) &&
          IsFiniteRange(p[8], -1.0f, 1.0f) && IsFiniteRange(p[9], -1.0f, 1.0f) &&
          IsFiniteRange(p[10], -1.0f, 1.0f) && IsFiniteRange(p[11], -1.0f, 1.0f) &&
          IsFiniteRange(p[12], -1.0f, 1.0f);
    case GOHO_RACK_011_MODULE_MARBLES:
      return IsFiniteRange(p[0], 0.0f, 6.0f) && std::floor(p[0]) == p[0] &&
          IsFiniteRange(p[1], 0.0f, 2.0f) && std::floor(p[1]) == p[1] &&
          IsFiniteRange(p[2], 0.0f, 1.0f) && IsFiniteRange(p[3], 0.0f, 1.0f) &&
          IsFiniteRange(p[4], 0.0f, 1.0f) && IsFiniteRange(p[5], 0.0f, 1.0f) &&
          IsFiniteRange(p[6], 0.0f, 1.0f) && IsFiniteRange(p[7], 0.0f, 1.0f) &&
          IsFiniteRange(p[8], 0.0f, 2.0f) && std::floor(p[8]) == p[8] &&
          IsFiniteRange(p[9], 0.0f, 2.0f) && std::floor(p[9]) == p[9] &&
          IsFiniteRange(p[10], 0.0f, 1.0f) && IsFiniteRange(p[11], 0.0f, 1.0f) &&
          IsFiniteRange(p[12], 0.0f, 1.0f) && IsFiniteRange(p[13], 0.0f, 2.0f) &&
          std::floor(p[13]) == p[13] && IsFiniteRange(p[14], 0.0f, 1.0f) &&
          IsFiniteRange(p[15], 0.0f, 1.0f) && IsFiniteRange(p[16], 0.0f, 1.0f) &&
          IsFiniteRange(p[17], 0.0f, 1.0f) && IsFiniteRange(p[18], 0.0f, 5.0f) &&
          std::floor(p[18]) == p[18];
    case GOHO_RACK_011_MODULE_CUSTOM:
      return true;
    default:
      return false;
  }
}

std::size_t InputPortCount(std::uint32_t type, std::uint32_t signal) {
  if (signal == GOHO_RACK_011_SIGNAL_AUDIO) {
    switch (type) {
      case GOHO_RACK_011_MODULE_RINGS: return 1U;
      case GOHO_RACK_011_MODULE_CLOUDS: return 2U;
      case GOHO_RACK_011_MODULE_WARPS: return 2U;
      case GOHO_RACK_011_MODULE_CUSTOM: return 1U;
      case GOHO_RACK_011_MODULE_BEADS: return 2U;
      default: return 0U;
    }
  }
  if (signal == GOHO_RACK_011_SIGNAL_CV) {
    switch (type) {
      case GOHO_RACK_011_MODULE_PLAITS: return 7U;
      case GOHO_RACK_011_MODULE_RINGS: return 6U;
      case GOHO_RACK_011_MODULE_CLOUDS: return 6U;
      case GOHO_RACK_011_MODULE_WARPS: return 4U;
      case GOHO_RACK_011_MODULE_BEADS: return 8U;
      default: return 0U;
    }
  }
  if (signal == GOHO_RACK_011_SIGNAL_GATE) {
    switch (type) {
      case GOHO_RACK_011_MODULE_PLAITS: return 1U;
      case GOHO_RACK_011_MODULE_RINGS: return 1U;
      case GOHO_RACK_011_MODULE_CLOUDS: return 2U;
      case GOHO_RACK_011_MODULE_BEADS: return 2U;
      case GOHO_RACK_011_MODULE_MARBLES: return 2U;
      default: return 0U;
    }
  }
  return 0U;
}

std::size_t OutputPortCount(std::uint32_t type, std::uint32_t signal) {
  if (signal == GOHO_RACK_011_SIGNAL_AUDIO) {
    switch (type) {
      case GOHO_RACK_011_MODULE_PLAITS:
      case GOHO_RACK_011_MODULE_RINGS:
      case GOHO_RACK_011_MODULE_WARPS: return 2U;
      case GOHO_RACK_011_MODULE_CLOUDS: return 2U;
      case GOHO_RACK_011_MODULE_CUSTOM: return 1U;
      case GOHO_RACK_011_MODULE_BEADS: return 2U;
      default: return 0U;
    }
  }
  if (signal == GOHO_RACK_011_SIGNAL_CV)
    return type == GOHO_RACK_011_MODULE_MARBLES ? 4U : 0U;
  if (signal == GOHO_RACK_011_SIGNAL_GATE)
    return type == GOHO_RACK_011_MODULE_MARBLES ? 3U : 0U;
  return 0U;
}

bool FindModule(const PatchDraft& draft, std::uint32_t id,
                std::size_t* index) {
  for (std::size_t i = 0U; i < draft.module_count; ++i) {
    if (draft.modules[i].id == id) {
      if (index != nullptr) *index = i;
      return true;
    }
  }
  return false;
}

CustomGraphDraft* FindCustomGraph(PatchDraft* draft,
                                 std::uint32_t instance_id,
                                 bool create = false) {
  if (draft == nullptr) return nullptr;
  for (std::size_t i = 0U; i < draft->custom_graph_count; ++i)
    if (draft->custom_graphs[i].instance_id == instance_id)
      return &draft->custom_graphs[i];
  if (!create || draft->custom_graph_count >= GOHO_RACK_011_MAX_MODULES)
    return nullptr;
  CustomGraphDraft& graph = draft->custom_graphs[draft->custom_graph_count++];
  graph = CustomGraphDraft{};
  graph.instance_id = instance_id;
  return &graph;
}

const CustomGraphDraft* FindCustomGraph(const PatchDraft& draft,
                                        std::uint32_t instance_id) {
  for (std::size_t i = 0U; i < draft.custom_graph_count; ++i)
    if (draft.custom_graphs[i].instance_id == instance_id)
      return &draft.custom_graphs[i];
  return nullptr;
}

bool FindCustomNode(const CustomGraphDraft& graph, std::uint32_t id,
                    std::size_t* index) {
  for (std::size_t i = 0U; i < graph.node_count; ++i) {
    if (graph.nodes[i].id == id) {
      if (index != nullptr) *index = i;
      return true;
    }
  }
  return false;
}

std::size_t CustomExpectedParameters(std::uint32_t type) {
  switch (type) {
    case GOHO_RACK_011_CUSTOM_FILTER_LOWPASS: return 2U;
    case GOHO_RACK_011_CUSTOM_GAIN: return 1U;
    case GOHO_RACK_011_CUSTOM_OSCILLATOR_SINE: return 2U;
    case GOHO_RACK_011_CUSTOM_MIXER: return 4U;
    case GOHO_RACK_011_CUSTOM_REVERB: return 4U;
    case GOHO_RACK_011_CUSTOM_AUDIO_INPUT:
    case GOHO_RACK_011_CUSTOM_AUDIO_OUTPUT: return 0U;
    default: return SIZE_MAX;
  }
}

bool ValidateCustom(const CustomGraphDraft& graph, CustomRuntime* target) {
  if (target == nullptr || graph.node_count < 2U ||
      graph.node_count > kCustomNodes || graph.edge_count == 0U ||
      graph.edge_count > kCustomEdges) return false;

  std::size_t input_index = kCustomNodes;
  std::size_t output_index = kCustomNodes;
  std::size_t indegree[kCustomNodes] = {};
  std::size_t incoming[kCustomNodes] = {};
  for (std::size_t i = 0U; i < graph.node_count; ++i) {
    const CustomNodeSpec& node = graph.nodes[i];
    if (node.parameter_count != CustomExpectedParameters(node.type)) return false;
    for (std::size_t j = i + 1U; j < graph.node_count; ++j)
      if (node.id == graph.nodes[j].id) return false;
    for (std::size_t p = 0U; p < node.parameter_count; ++p)
      if (!std::isfinite(node.parameters[p])) return false;
    if (node.type == GOHO_RACK_011_CUSTOM_AUDIO_INPUT) {
      if (input_index != kCustomNodes) return false;
      input_index = i;
    } else if (node.type == GOHO_RACK_011_CUSTOM_AUDIO_OUTPUT) {
      if (output_index != kCustomNodes) return false;
      output_index = i;
    } else if (node.type == GOHO_RACK_011_CUSTOM_FILTER_LOWPASS) {
      if (!IsFiniteRange(node.parameters[0], kMinFilterHz, kMaxFilterHz) ||
          !IsFiniteRange(node.parameters[1], 0.0f, 1.0f)) return false;
    } else if (node.type == GOHO_RACK_011_CUSTOM_GAIN) {
      if (!IsFiniteRange(node.parameters[0], 0.0f, kMaxCustomGain)) return false;
    } else if (node.type == GOHO_RACK_011_CUSTOM_OSCILLATOR_SINE) {
      if (!IsFiniteRange(node.parameters[0], 1.0f, 20000.0f) ||
          !IsFiniteRange(node.parameters[1], 0.0f, 1.0f)) return false;
    } else if (node.type == GOHO_RACK_011_CUSTOM_MIXER) {
      for (float value : node.parameters)
        if (!IsFiniteRange(value, 0.0f, kMaxCustomGain)) return false;
    } else if (node.type == GOHO_RACK_011_CUSTOM_REVERB) {
      for (std::size_t p = 0U; p < 2U; ++p)
        if (!IsFiniteRange(node.parameters[p], 0.0f, 1.0f)) return false;
      for (std::size_t p = 2U; p < 4U; ++p)
        if (!IsFiniteRange(node.parameters[p], 0.0f, 0.8f)) return false;
    }
  }
  if (input_index == kCustomNodes || output_index == kCustomNodes) return false;

  for (std::size_t i = 0U; i < graph.edge_count; ++i) {
    const CustomEdgeSpec& edge = graph.edges[i];
    std::size_t from = 0U;
    std::size_t to = 0U;
    if (edge.source_id == edge.destination_id || edge.source_port != 0U ||
        !FindCustomNode(graph, edge.source_id, &from) ||
        !FindCustomNode(graph, edge.destination_id, &to)) return false;
    const std::uint32_t type = graph.nodes[to].type;
    if (graph.nodes[from].type == GOHO_RACK_011_CUSTOM_AUDIO_OUTPUT ||
        type == GOHO_RACK_011_CUSTOM_AUDIO_INPUT ||
        (type == GOHO_RACK_011_CUSTOM_MIXER
            ? edge.destination_port >= kCustomInputs
            : edge.destination_port != 0U)) return false;
    for (std::size_t j = 0U; j < i; ++j)
      if (graph.edges[j].destination_id == edge.destination_id &&
          graph.edges[j].destination_port == edge.destination_port)
        return false;
    ++indegree[to];
    ++incoming[to];
  }
  if (indegree[input_index] != 0U || incoming[output_index] != 1U) return false;
  for (std::size_t i = 0U; i < graph.node_count; ++i) {
    const std::uint32_t type = graph.nodes[i].type;
    if ((type == GOHO_RACK_011_CUSTOM_FILTER_LOWPASS ||
         type == GOHO_RACK_011_CUSTOM_GAIN ||
         type == GOHO_RACK_011_CUSTOM_REVERB ||
         type == GOHO_RACK_011_CUSTOM_AUDIO_OUTPUT) && incoming[i] != 1U)
      return false;
    if (type == GOHO_RACK_011_CUSTOM_MIXER &&
        (incoming[i] < 2U || incoming[i] > kCustomInputs)) return false;
    if ((type == GOHO_RACK_011_CUSTOM_AUDIO_INPUT ||
         type == GOHO_RACK_011_CUSTOM_OSCILLATOR_SINE) && incoming[i] != 0U)
      return false;
  }

  std::size_t order[kCustomNodes] = {};
  bool emitted[kCustomNodes] = {};
  std::size_t remaining[kCustomNodes] = {};
  std::copy(indegree, indegree + graph.node_count, remaining);
  for (std::size_t out = 0U; out < graph.node_count; ++out) {
    std::size_t current = kCustomNodes;
    for (std::size_t i = 0U; i < graph.node_count; ++i)
      if (!emitted[i] && remaining[i] == 0U) { current = i; break; }
    if (current == kCustomNodes) return false;
    emitted[current] = true;
    order[out] = current;
    for (std::size_t e = 0U; e < graph.edge_count; ++e) {
      if (graph.edges[e].source_id != graph.nodes[current].id)
        continue;
      std::size_t destination = 0U;
      if (!FindCustomNode(graph, graph.edges[e].destination_id,
                          &destination) || remaining[destination] == 0U)
        return false;
      --remaining[destination];
    }
  }

  bool reaches_output[kCustomNodes] = {};
  reaches_output[output_index] = true;
  for (std::size_t reverse = graph.node_count; reverse > 0U; --reverse) {
    const std::size_t source = order[reverse - 1U];
    for (std::size_t e = 0U; e < graph.edge_count; ++e) {
      if (graph.edges[e].source_id != graph.nodes[source].id)
        continue;
      std::size_t destination = 0U;
      if (!FindCustomNode(graph, graph.edges[e].destination_id,
                          &destination)) return false;
      if (reaches_output[destination]) reaches_output[source] = true;
    }
  }
  for (std::size_t i = 0U; i < graph.node_count; ++i)
    if (graph.nodes[i].type != GOHO_RACK_011_CUSTOM_AUDIO_INPUT &&
        !reaches_output[i]) return false;

  CustomRuntime& runtime = *target;
  runtime.instance_id = graph.instance_id;
  runtime.node_count = graph.node_count;
  runtime.output_index = 0U;
  std::fill(runtime.values, runtime.values + kCustomNodes, 0.0f);
  std::fill(runtime.reverb_buffer, runtime.reverb_buffer + kReverbSamples, 0U);
  std::size_t original_to_sorted[kCustomNodes] = {};
  for (std::size_t i = 0U; i < graph.node_count; ++i) {
    original_to_sorted[order[i]] = i;
    const CustomNodeSpec& spec = graph.nodes[order[i]];
    CustomCompiledNode& node = runtime.nodes[i];
    node.id = spec.id;
    node.type = spec.type;
    node.input_count = 0U;
    for (std::size_t p = 0U; p < spec.parameter_count; ++p)
      node.parameters[p] = spec.parameters[p];
    if (spec.type == GOHO_RACK_011_CUSTOM_FILTER_LOWPASS) {
      goho::dsp::filter::BiquadCoefficients coefficients;
      const float q = kMinFilterQ + spec.parameters[1] *
          (kMaxFilterQ - kMinFilterQ);
      if (!goho::dsp::filter::DesignBiquad(
          goho::dsp::filter::BiquadType::kLowPass,
          static_cast<float>(GOHO_RACK_011_SAMPLE_RATE), spec.parameters[0], q,
          &coefficients) || !node.filter.Init(coefficients)) return false;
    } else if (spec.type == GOHO_RACK_011_CUSTOM_OSCILLATOR_SINE) {
      node.oscillator.Init(static_cast<float>(GOHO_RACK_011_SAMPLE_RATE),
                           spec.parameters[0]);
    } else if (spec.type == GOHO_RACK_011_CUSTOM_REVERB) {
      runtime.reverb.Init(runtime.reverb_buffer,
          static_cast<float>(GOHO_RACK_011_SAMPLE_RATE));
      runtime.reverb.set_mix(spec.parameters[0]);
      runtime.reverb.set_time(spec.parameters[1]);
      ConfigureOptionalReverbShape(runtime.reverb, spec.parameters[2],
                                   spec.parameters[3], 0);
    }
    for (std::size_t e = 0U; e < graph.edge_count; ++e) {
      const CustomEdgeSpec& edge = graph.edges[e];
      if (edge.destination_id != spec.id) continue;
      std::size_t source_original = 0U;
      if (!FindCustomNode(graph, edge.source_id, &source_original) ||
          node.input_count >= kCustomInputs) return false;
      const std::size_t slot = node.input_count++;
      node.input_source[slot] = static_cast<std::uint8_t>(
          original_to_sorted[source_original]);
      node.input_port[slot] = static_cast<std::uint8_t>(edge.destination_port);
    }
    if (spec.type == GOHO_RACK_011_CUSTOM_AUDIO_OUTPUT)
      runtime.output_index = static_cast<std::uint8_t>(i);
  }
  return true;
}

float SafeMaster(float value) {
  if (!std::isfinite(value)) return 0.0f;
  const float magnitude = std::fabs(value);
  if (magnitude <= kMasterLimit) return value;
  const float limited = kMasterLimit + (1.0f - kMasterLimit) *
      std::tanh((magnitude - kMasterLimit) / (1.0f - kMasterLimit));
  return std::copysign(limited, value);
}

struct RackContext {
  ModuleState states[kStatePoolSize];
  BeadsState beads[kBeadsStatePoolSize];
  PatchPlan plans[2];
  PatchDraft draft;
  std::uint32_t active_index = 0U;
  std::uint32_t pending_index = 0U;
  bool initialized = false;
  bool patch_open = false;
  bool patch_pending = false;

  bool Init(std::uint32_t sample_rate) {
    if (sample_rate != GOHO_RACK_011_SAMPLE_RATE) return false;
    active_index = pending_index = 0U;
    plans[0].revision = 1U;
    plans[0].module_count = 0U;
    plans[0].edge_count = 0U;
    patch_pending = patch_open = false;
    initialized = true;
    return true;
  }

  bool Begin() {
    if (!initialized || patch_pending) return false;
    const PatchPlan& active = plans[active_index];
    draft = PatchDraft{};
    draft.module_count = active.module_count;
    draft.edge_count = active.edge_count;
    draft.master_gain = active.master_gain;
    for (std::size_t i = 0U; i < active.module_count; ++i) {
      draft.modules[i] = active.modules[i];
      draft.modules[i].state_slot = -1;
    }
    for (std::size_t i = 0U; i < active.edge_count; ++i) {
      const CompiledEdge& edge = active.edges[i];
      const ModuleConfig& source = active.modules[edge.source_index];
      AudioEdge spec = {};
      spec.source_id = source.id;
      spec.source_port = edge.source_port;
      spec.destination_is_master = edge.destination_is_master;
      if (edge.destination_is_master) {
        spec.destination_id = 0U;
        spec.destination_port = edge.master_port;
      } else {
        spec.destination_id = active.modules[edge.destination_index].id;
        spec.destination_port = edge.destination_port;
      }
      spec.signal_kind = edge.signal_kind;
      draft.edges[i] = spec;
    }
    draft.custom_graph_count = committed_custom_graph_count;
    for (std::size_t i = 0U; i < committed_custom_graph_count; ++i)
      draft.custom_graphs[i] = committed_custom_graphs[i];
    patch_open = true;
    return true;
  }

  void Clear() {
    draft.module_count = 0U;
    draft.edge_count = 0U;
    draft.custom_graph_count = 0U;
  }

  bool AddModule(std::uint32_t id, std::uint32_t type,
                 const float* parameters, std::uint32_t count) {
    if (!patch_open || draft.module_count >= GOHO_RACK_011_MAX_MODULES ||
        count > GOHO_RACK_011_MAX_PARAMETERS ||
        (count > 0U && parameters == nullptr)) return false;
    ModuleConfig module = {};
    module.id = id;
    module.type = type;
    module.parameter_count = count;
    module.state_slot = -1;
    if (count > 0U)
      std::copy(parameters, parameters + count, module.parameters);
    if (!ValidateModule(module)) return false;
    for (std::size_t i = 0U; i < draft.module_count; ++i)
      if (draft.modules[i].id == id) return false;
    draft.modules[draft.module_count++] = module;
    return true;
  }

  bool Connect(std::uint32_t source_id, std::uint32_t source_port,
               std::uint32_t destination_id, std::uint32_t destination_port,
               bool master, std::uint32_t signal_kind) {
    if (!patch_open || draft.edge_count >= GOHO_RACK_011_MAX_AUDIO_EDGES ||
        signal_kind > GOHO_RACK_011_SIGNAL_GATE) return false;
    if (master && signal_kind != GOHO_RACK_011_SIGNAL_AUDIO) return false;
    std::size_t source_index = 0U;
    if (!FindModule(draft, source_id, &source_index) ||
        source_port >= OutputPortCount(draft.modules[source_index].type, signal_kind))
      return false;
    std::size_t destination_index = 0U;
    if (master) {
      if (destination_port > GOHO_RACK_011_PORT_MASTER_R) return false;
    } else if (source_id == destination_id ||
        !FindModule(draft, destination_id, &destination_index) ||
        destination_port >= InputPortCount(draft.modules[destination_index].type,
                                           signal_kind)) {
      return false;
    }
    for (std::size_t i = 0U; i < draft.edge_count; ++i) {
      const AudioEdge& previous = draft.edges[i];
      if (previous.destination_id == (master ? 0U : destination_id) &&
          previous.destination_port == destination_port &&
          previous.signal_kind == signal_kind &&
          previous.destination_is_master == master) return false;
      if (previous.source_id == source_id && previous.source_port == source_port &&
          previous.signal_kind == signal_kind &&
          previous.destination_id == (master ? 0U : destination_id) &&
          previous.destination_port == destination_port &&
          previous.destination_is_master == master) return false;
    }
    draft.edges[draft.edge_count++] = {
        source_id, source_port, master ? 0U : destination_id,
        destination_port, signal_kind, master};
    return true;
  }

  CustomGraphDraft committed_custom_graphs[GOHO_RACK_011_MAX_MODULES] = {};
  std::size_t committed_custom_graph_count = 0U;

  bool CustomClear(std::uint32_t id) {
    std::size_t index = 0U;
    if (!patch_open || !FindModule(draft, id, &index) ||
        draft.modules[index].type != GOHO_RACK_011_MODULE_CUSTOM) return false;
    CustomGraphDraft* graph = FindCustomGraph(&draft, id, true);
    if (graph == nullptr) return false;
    graph->node_count = graph->edge_count = 0U;
    return true;
  }

  bool CustomAddNode(std::uint32_t instance_id, std::uint32_t id,
                     std::uint32_t type, const float* parameters,
                     std::uint32_t count) {
    std::size_t module_index = 0U;
    if (!patch_open || !FindModule(draft, instance_id, &module_index) ||
        draft.modules[module_index].type != GOHO_RACK_011_MODULE_CUSTOM ||
        count > kCustomInputs || (count > 0U && parameters == nullptr) ||
        count != CustomExpectedParameters(type)) return false;
    CustomGraphDraft* graph = FindCustomGraph(&draft, instance_id, true);
    if (graph == nullptr || graph->node_count >= kCustomNodes) return false;
    for (std::size_t i = 0U; i < graph->node_count; ++i)
      if (graph->nodes[i].id == id) return false;
    CustomNodeSpec node = {};
    node.id = id;
    node.type = type;
    node.parameter_count = count;
    if (count > 0U) std::copy(parameters, parameters + count, node.parameters);
    graph->nodes[graph->node_count++] = node;
    return true;
  }

  bool CustomConnect(std::uint32_t instance_id, std::uint32_t source_id,
                     std::uint32_t source_port,
                     std::uint32_t destination_id,
                     std::uint32_t destination_port) {
    std::size_t module_index = 0U;
    CustomGraphDraft* graph = FindCustomGraph(&draft, instance_id, false);
    if (!patch_open || !FindModule(draft, instance_id, &module_index) ||
        draft.modules[module_index].type != GOHO_RACK_011_MODULE_CUSTOM ||
        graph == nullptr || graph->edge_count >= kCustomEdges || source_port != 0U)
      return false;
    if (!FindCustomNode(*graph, source_id, nullptr) ||
        !FindCustomNode(*graph, destination_id, nullptr)) return false;
    CustomEdgeSpec edge = {source_id, source_port, destination_id,
                           destination_port};
    graph->edges[graph->edge_count++] = edge;
    return true;
  }

  bool Compile(PatchPlan* plan) {
    if (plan == nullptr || !patch_open ||
        draft.module_count > GOHO_RACK_011_MAX_MODULES ||
        draft.edge_count > GOHO_RACK_011_MAX_AUDIO_EDGES ||
        !IsFiniteRange(draft.master_gain, 0.0f, kMaxMasterGain)) return false;
    plan->custom_count = 0U;
    std::size_t indegree[GOHO_RACK_011_MAX_MODULES] = {};
    for (std::size_t i = 0U; i < draft.module_count; ++i) {
      if (!ValidateModule(draft.modules[i])) return false;
      for (std::size_t j = i + 1U; j < draft.module_count; ++j)
        if (draft.modules[i].id == draft.modules[j].id) return false;
    }
    for (std::size_t i = 0U; i < draft.edge_count; ++i) {
      const AudioEdge& edge = draft.edges[i];
      std::size_t from = 0U;
      if (!FindModule(draft, edge.source_id, &from) ||
          edge.source_port >= OutputPortCount(draft.modules[from].type, edge.signal_kind))
        return false;
      if (edge.destination_is_master) {
        if (edge.destination_port > GOHO_RACK_011_PORT_MASTER_R) return false;
      } else {
        std::size_t to = 0U;
        if (edge.source_id == edge.destination_id ||
            !FindModule(draft, edge.destination_id, &to) ||
            edge.destination_port >= InputPortCount(draft.modules[to].type, edge.signal_kind))
          return false;
        ++indegree[to];
      }
      for (std::size_t j = 0U; j < i; ++j) {
        const AudioEdge& prev = draft.edges[j];
        if (prev.destination_id == edge.destination_id &&
            prev.destination_port == edge.destination_port &&
            prev.signal_kind == edge.signal_kind &&
            prev.destination_is_master == edge.destination_is_master) return false;
        if (prev.source_id == edge.source_id &&
            prev.source_port == edge.source_port &&
            prev.destination_id == edge.destination_id &&
            prev.destination_port == edge.destination_port &&
            prev.signal_kind == edge.signal_kind &&
            prev.destination_is_master == edge.destination_is_master)
          return false;
      }
    }
    for (std::size_t i = 0U; i < draft.custom_graph_count; ++i) {
      std::size_t module_index = 0U;
      const CustomGraphDraft& graph = draft.custom_graphs[i];
      if (!FindModule(draft, graph.instance_id, &module_index) ||
          draft.modules[module_index].type != GOHO_RACK_011_MODULE_CUSTOM ||
          plan->custom_count >= GOHO_RACK_011_MAX_MODULES ||
          !ValidateCustom(graph, &plan->customs[plan->custom_count])) return false;
      ++plan->custom_count;
    }
    for (std::size_t i = 0U; i < draft.module_count; ++i) {
      if (draft.modules[i].type != GOHO_RACK_011_MODULE_CUSTOM) continue;
      if (FindCustomGraph(draft, draft.modules[i].id) == nullptr) return false;
    }

    std::size_t order[GOHO_RACK_011_MAX_MODULES] = {};
    bool emitted[GOHO_RACK_011_MAX_MODULES] = {};
    std::size_t remaining[GOHO_RACK_011_MAX_MODULES] = {};
    std::copy(indegree, indegree + draft.module_count, remaining);
    for (std::size_t out = 0U; out < draft.module_count; ++out) {
      std::size_t current = GOHO_RACK_011_MAX_MODULES;
      for (std::size_t i = 0U; i < draft.module_count; ++i)
        if (!emitted[i] && remaining[i] == 0U) { current = i; break; }
      if (current == GOHO_RACK_011_MAX_MODULES) return false;
      emitted[current] = true;
      order[out] = current;
      for (std::size_t e = 0U; e < draft.edge_count; ++e) {
        if (draft.edges[e].destination_is_master ||
            draft.edges[e].source_id != draft.modules[current].id) continue;
        std::size_t destination = 0U;
        if (!FindModule(draft, draft.edges[e].destination_id, &destination) ||
            remaining[destination] == 0U) return false;
        --remaining[destination];
      }
    }

    plan->module_count = draft.module_count;
    plan->edge_count = draft.edge_count;
    plan->master_gain = draft.master_gain;
    plan->master_connected[0] = plan->master_connected[1] = false;
    std::memset(plan->input_connections, 0, sizeof(plan->input_connections));
    std::memset(plan->cv_input_connected, 0, sizeof(plan->cv_input_connected));
    std::memset(plan->gate_input_connected, 0, sizeof(plan->gate_input_connected));
    for (std::size_t i = 0U; i < draft.module_count; ++i) {
      plan->modules[i] = draft.modules[order[i]];
      plan->modules[i].state_slot = -1;
      plan->order[i] = static_cast<std::uint8_t>(i);
    }
    for (std::size_t e = 0U; e < draft.edge_count; ++e) {
      const AudioEdge& edge = draft.edges[e];
      std::size_t source_original = 0U;
      if (!FindModule(draft, edge.source_id, &source_original)) return false;
      std::size_t source_sorted = 0U;
      while (source_sorted < draft.module_count &&
          plan->modules[source_sorted].id != edge.source_id) ++source_sorted;
      if (source_sorted >= draft.module_count) return false;
      CompiledEdge compiled = {};
      compiled.source_index = static_cast<std::uint8_t>(source_sorted);
      compiled.source_port = static_cast<std::uint8_t>(edge.source_port);
      compiled.signal_kind = static_cast<std::uint8_t>(edge.signal_kind);
      compiled.destination_is_master = edge.destination_is_master;
      if (edge.destination_is_master) {
        compiled.master_port = static_cast<std::uint8_t>(edge.destination_port);
        plan->master_connected[edge.destination_port] = true;
      } else {
        std::size_t destination_sorted = 0U;
        while (destination_sorted < draft.module_count &&
            plan->modules[destination_sorted].id != edge.destination_id)
          ++destination_sorted;
        if (destination_sorted >= draft.module_count) return false;
        compiled.destination_index = static_cast<std::uint8_t>(destination_sorted);
        compiled.destination_port = static_cast<std::uint8_t>(edge.destination_port);
        if (edge.signal_kind == GOHO_RACK_011_SIGNAL_AUDIO)
          ++plan->input_connections[destination_sorted][edge.destination_port];
        else if (edge.signal_kind == GOHO_RACK_011_SIGNAL_CV)
          plan->cv_input_connected[destination_sorted][edge.destination_port] = true;
        else if (edge.signal_kind == GOHO_RACK_011_SIGNAL_GATE)
          plan->gate_input_connected[destination_sorted][edge.destination_port] = true;
      }
      plan->edges[e] = compiled;
    }

    bool newly_allocated[kStatePoolSize] = {};
    bool newly_allocated_beads[kBeadsStatePoolSize] = {};
    for (std::size_t i = 0U; i < plan->module_count; ++i) {
      ModuleConfig& module = plan->modules[i];
      std::int32_t slot = -1;
      for (std::size_t s = 0U; s < kStatePoolSize; ++s)
        if (states[s].allocated && states[s].id == module.id &&
            states[s].type == module.type) { slot = static_cast<std::int32_t>(s); break; }
      if (slot < 0) {
        for (std::size_t s = 0U; s < kStatePoolSize; ++s)
          if (!states[s].allocated) { slot = static_cast<std::int32_t>(s); break; }
        if (slot < 0) {
          ReleaseNewStates(newly_allocated);
          ReleaseNewBeads(newly_allocated_beads);
          return false;
        }
        newly_allocated[slot] = true;
        if (!states[slot].Init(module.id, module.type)) {
          states[slot].allocated = false;
          ReleaseNewStates(newly_allocated);
          ReleaseNewBeads(newly_allocated_beads);
          return false;
        }
      }
      module.state_slot = slot;
      if (module.type == GOHO_RACK_011_MODULE_BEADS) {
        ModuleState& module_state = states[slot];
        std::int32_t beads_slot = module_state.beads_slot;
        if (beads_slot < 0 ||
            !beads[beads_slot].allocated || beads[beads_slot].id != module.id) {
          beads_slot = -1;
          for (std::size_t s = 0U; s < kBeadsStatePoolSize; ++s) {
            if (beads[s].allocated && beads[s].id == module.id) {
              beads_slot = static_cast<std::int32_t>(s);
              break;
            }
          }
          if (beads_slot < 0) {
            for (std::size_t s = 0U; s < kBeadsStatePoolSize; ++s) {
              if (!beads[s].allocated) {
                beads_slot = static_cast<std::int32_t>(s);
                break;
              }
            }
            if (beads_slot < 0 || !beads[beads_slot].Init(module.id)) {
              if (beads_slot >= 0) beads[beads_slot].allocated = false;
              ReleaseNewStates(newly_allocated);
              ReleaseNewBeads(newly_allocated_beads);
              return false;
            }
            newly_allocated_beads[beads_slot] = true;
          }
          module_state.beads_slot = beads_slot;
        }
      }
    }
    plan->revision = plans[active_index].revision + 1U;
    if (plan->revision == 0U) plan->revision = 1U;
    committed_custom_graph_count = draft.custom_graph_count;
    for (std::size_t i = 0U; i < committed_custom_graph_count; ++i)
      committed_custom_graphs[i] = draft.custom_graphs[i];
    return true;
  }

  void ReleaseNewStates(const bool* newly_allocated) {
    for (std::size_t i = 0U; i < kStatePoolSize; ++i)
      if (newly_allocated[i]) states[i].allocated = false;
  }

  void ReleaseNewBeads(const bool* newly_allocated) {
    for (std::size_t i = 0U; i < kBeadsStatePoolSize; ++i)
      if (newly_allocated[i]) beads[i].allocated = false;
  }

  void ActivatePending() {
    active_index = pending_index;
    patch_pending = false;
    for (std::size_t s = 0U; s < kStatePoolSize; ++s) states[s].active = false;
    for (std::size_t s = 0U; s < kBeadsStatePoolSize; ++s) beads[s].active = false;
    const PatchPlan& plan = plans[active_index];
    for (std::size_t i = 0U; i < plan.module_count; ++i) {
      const std::int32_t slot = plan.modules[i].state_slot;
      states[slot].active = true;
      if (plan.modules[i].type == GOHO_RACK_011_MODULE_BEADS) {
        const std::int32_t beads_slot = states[slot].beads_slot;
        if (beads_slot >= 0) beads[beads_slot].active = true;
      }
    }
    for (std::size_t s = 0U; s < kStatePoolSize; ++s)
      if (states[s].allocated && !states[s].active) states[s].allocated = false;
    for (std::size_t s = 0U; s < kBeadsStatePoolSize; ++s)
      if (beads[s].allocated && !beads[s].active) beads[s].allocated = false;
  }

  bool ProcessCustom(CustomRuntime& runtime, float input_sample,
                     float* output_sample) {
    if (output_sample == nullptr || runtime.node_count == 0U) return false;
    for (std::size_t i = 0U; i < runtime.node_count; ++i) {
      CustomCompiledNode& node = runtime.nodes[i];
      float value = 0.0f;
      if (node.type == GOHO_RACK_011_CUSTOM_AUDIO_INPUT) {
        value = input_sample;
      } else if (node.type == GOHO_RACK_011_CUSTOM_OSCILLATOR_SINE) {
        value = node.oscillator.Process() * node.parameters[1];
      } else if (node.type == GOHO_RACK_011_CUSTOM_FILTER_LOWPASS) {
        value = node.filter.Process(runtime.values[node.input_source[0]]);
      } else if (node.type == GOHO_RACK_011_CUSTOM_GAIN) {
        value = runtime.values[node.input_source[0]] * node.parameters[0];
      } else if (node.type == GOHO_RACK_011_CUSTOM_MIXER) {
        for (std::size_t n = 0U; n < node.input_count; ++n)
          value += runtime.values[node.input_source[n]] *
                   node.parameters[node.input_port[n]];
      } else if (node.type == GOHO_RACK_011_CUSTOM_REVERB) {
        beads::FloatFrame frame = {};
        const float source = runtime.values[node.input_source[0]];
        frame.l = frame.r = source;
        runtime.reverb.Process(&frame, 1U);
        value = 0.5f * (frame.l + frame.r);
      } else if (node.type == GOHO_RACK_011_CUSTOM_AUDIO_OUTPUT) {
        value = runtime.values[node.input_source[0]];
      }
      runtime.values[i] = std::isfinite(value) ? value : 0.0f;
    }
    *output_sample = runtime.values[runtime.output_index];
    return true;
  }

  void ProcessBeads(const ModuleConfig& config, ModuleState& state,
                    std::size_t frames) {
    if (state.beads_slot < 0 ||
        static_cast<std::size_t>(state.beads_slot) >= kBeadsStatePoolSize)
      return;
    BeadsState& beads_state = beads[state.beads_slot];
    const int quality = static_cast<int>(config.parameters[12]);
    if (beads_state.media != quality) {
      beads_state.media = quality;
      beads_state.processor.Configure(
          static_cast<beads::Processor::Media>(quality), false);
      beads_state.native_rate = beads_state.processor.sample_rate();
      beads_state.ResetStream();
    }

    beads::Parameters parameters = {};
    parameters.time = {ModuleState::ClampUnit(config.parameters[0] + ModuleState::MeanSignal(state.cv_input[0], frames, state.cv_connected[0]) * 0.5f), config.parameters[8], 0.0f, false};
    parameters.size = {ModuleState::ClampUnit(config.parameters[1] + ModuleState::MeanSignal(state.cv_input[1], frames, state.cv_connected[1]) * 0.5f), config.parameters[9], 0.0f, false};
    parameters.pitch = {std::max(-48.0f, std::min(48.0f, config.parameters[2] + ModuleState::MeanSignal(state.cv_input[2], frames, state.cv_connected[2]) * 48.0f)), config.parameters[10], 0.0f, false};
    parameters.shape = {ModuleState::ClampUnit(config.parameters[4] + ModuleState::MeanSignal(state.cv_input[4], frames, state.cv_connected[4]) * 0.5f), config.parameters[11], 0.0f, false};
    parameters.monophonic_mode = false;
    const beads::ModulatedParameter density = {ModuleState::ClampUnit(config.parameters[3] + ModuleState::MeanSignal(state.cv_input[3], frames, state.cv_connected[3]) * 0.5f), 0.0f};
    const beads::Processor::MixParameters mix = {
        ModuleState::ClampUnit(config.parameters[6] + ModuleState::MeanSignal(state.cv_input[5], frames, state.cv_connected[5]) * 0.5f),
        ModuleState::ClampUnit(config.parameters[5] + ModuleState::MeanSignal(state.cv_input[6], frames, state.cv_connected[6]) * 0.5f),
        ModuleState::ClampUnit(config.parameters[7] + ModuleState::MeanSignal(state.cv_input[7], frames, state.cv_connected[7]) * 0.5f), false};
    const double down_step = beads_state.external_rate / beads_state.native_rate;
    const double up_step = beads_state.native_rate / beads_state.external_rate;

    for (std::size_t i = 0U; i < frames; ++i) {
      beads::FloatFrame current = {};
      current.l = std::max(-4.0f, std::min(4.0f, state.input[0][i]));
      current.r = std::max(-4.0f, std::min(4.0f, state.input[1][i]));
      while (beads_state.down_phase < 1.0) {
        beads_state.input[beads_state.fill] = beads_state.previous_input +
            static_cast<float>(beads_state.down_phase) *
            (current - beads_state.previous_input);
        const bool trigger_high = state.gate_input[0][i] > 0.5f;
        if (trigger_high && !state.previous_gate_input[0]) beads_state.pending_trigger = true;
        state.previous_gate_input[0] = trigger_high;
        beads_state.gates[beads_state.fill] = stmlib::ExtractGateFlags(
            beads_state.previous_gate, trigger_high);
        beads_state.previous_gate = trigger_high;
        beads_state.freeze[beads_state.fill] = config.parameters[13] >= 0.5f ||
            state.gate_input[1][i] > 0.5f;
        if (beads_state.pending_trigger) {
          beads_state.block_seed = true;
          beads_state.pending_trigger = false;
        }
        if (++beads_state.fill == kBeadsBlockFrames) {
          const beads::SeedButtonState seed = beads_state.block_seed
              ? beads::SEED_BUTTON_STATE_ON : beads::SEED_BUTTON_STATE_OFF;
          beads_state.processor.Process(seed, nullptr, beads_state.freeze,
              density, parameters, mix, beads_state.input, beads_state.output,
              kBeadsBlockFrames);
          for (std::size_t frame = 0U; frame < kBeadsBlockFrames; ++frame)
            beads_state.Push(beads_state.output[frame]);
          beads_state.fill = 0U;
          beads_state.block_seed = false;
        }
        beads_state.down_phase += down_step;
      }
      beads_state.down_phase -= 1.0;
      beads_state.previous_input = current;

      const beads::FloatFrame rendered = beads_state.previous_output +
          static_cast<float>(beads_state.up_phase) *
          (beads_state.current_output - beads_state.previous_output);
      state.output[0][i] = rendered.l;
      state.output[1][i] = rendered.r;
      beads_state.up_phase += up_step;
      while (beads_state.up_phase >= 1.0) {
        beads_state.up_phase -= 1.0;
        beads_state.previous_output = beads_state.current_output;
        beads_state.current_output = beads_state.Pop();
      }
    }
  }

  void ProcessState(PatchPlan& plan, std::size_t module_index,
                    std::size_t frames) {
    const ModuleConfig& config = plan.modules[module_index];
    ModuleState& state = states[config.state_slot];
    if (config.type == GOHO_RACK_011_MODULE_PLAITS) {
      state.ProcessPlaits(config, frames);
    } else if (config.type == GOHO_RACK_011_MODULE_RINGS) {
      state.ProcessRings(config, frames);
    } else if (config.type == GOHO_RACK_011_MODULE_CLOUDS) {
      const bool left = plan.input_connections[module_index][0] > 0U;
      const bool right = plan.input_connections[module_index][1] > 0U;
      state.clouds_input_connected_[0] = left;
      state.clouds_input_connected_[1] = right;
      state.ProcessClouds(config, frames, left != right);
    } else if (config.type == GOHO_RACK_011_MODULE_WARPS) {
      state.ProcessWarps(config, frames);
    } else if (config.type == GOHO_RACK_011_MODULE_CUSTOM) {
      CustomRuntime* runtime = nullptr;
      for (std::size_t i = 0U; i < plan.custom_count; ++i)
        if (plan.customs[i].instance_id == config.id) {
          runtime = &plan.customs[i];
          break;
        }
      for (std::size_t i = 0U; i < frames; ++i) {
        float value = 0.0f;
        if (runtime != nullptr) ProcessCustom(*runtime, state.input[0][i], &value);
        state.output[0][i] = value;
      }
    } else if (config.type == GOHO_RACK_011_MODULE_BEADS) {
      ProcessBeads(config, state, frames);
    } else if (config.type == GOHO_RACK_011_MODULE_MARBLES) {
      state.ProcessMarbles(config, frames);
    }
  }

  bool Process(float* interleaved, std::uint32_t frame_count) {
    if (!initialized || frame_count > GOHO_RACK_011_MAX_FRAMES ||
        (frame_count > 0U && interleaved == nullptr)) return false;
    if (frame_count == 0U) return true;
    if (patch_pending) ActivatePending();
    PatchPlan& plan = plans[active_index];
    float master[2][GOHO_RACK_011_MAX_FRAMES] = {};
    for (std::size_t i = 0U; i < plan.module_count; ++i) {
      ModuleState& state = states[plan.modules[i].state_slot];
      for (std::size_t channel = 0U; channel < 2U; ++channel) {
        std::fill(state.input[channel], state.input[channel] + frame_count, 0.0f);
        std::fill(state.output[channel], state.output[channel] + frame_count, 0.0f);
      }
      for (std::size_t channel = 0U; channel < 8U; ++channel) {
        std::fill(state.cv_input[channel], state.cv_input[channel] + frame_count, 0.0f);
        std::fill(state.cv_output[channel], state.cv_output[channel] + frame_count, 0.0f);
        std::fill(state.gate_input[channel], state.gate_input[channel] + frame_count, 0.0f);
        std::fill(state.gate_output[channel], state.gate_output[channel] + frame_count, 0.0f);
        state.cv_connected[channel] = plan.cv_input_connected[i][channel];
        state.gate_connected[channel] = plan.gate_input_connected[i][channel];
      }
    }

    for (std::size_t order = 0U; order < plan.module_count; ++order) {
      const std::size_t source_index = plan.order[order];
      ProcessState(plan, source_index, frame_count);
      const ModuleConfig& source_config = plan.modules[source_index];
      ModuleState& source = states[source_config.state_slot];
      for (std::size_t e = 0U; e < plan.edge_count; ++e) {
        const CompiledEdge& edge = plan.edges[e];
        if (edge.source_index != source_index) continue;
        if (edge.destination_is_master) {
          float* destination = master[edge.master_port];
          for (std::size_t f = 0U; f < frame_count; ++f)
            destination[f] += source.output[edge.source_port][f];
        } else {
          ModuleState& destination = states[
              plan.modules[edge.destination_index].state_slot];
          const float* output_buffer = nullptr;
          float* input_buffer = nullptr;
          if (edge.signal_kind == GOHO_RACK_011_SIGNAL_AUDIO) {
            output_buffer = source.output[edge.source_port];
            input_buffer = destination.input[edge.destination_port];
          } else if (edge.signal_kind == GOHO_RACK_011_SIGNAL_CV) {
            output_buffer = source.cv_output[edge.source_port];
            input_buffer = destination.cv_input[edge.destination_port];
          } else {
            output_buffer = source.gate_output[edge.source_port];
            input_buffer = destination.gate_input[edge.destination_port];
          }
          for (std::size_t f = 0U; f < frame_count; ++f) {
            if (edge.signal_kind == GOHO_RACK_011_SIGNAL_GATE)
              input_buffer[f] = std::max(input_buffer[f], output_buffer[f]);
            else
              input_buffer[f] += output_buffer[f];
          }
        }
      }
    }

    for (std::size_t f = 0U; f < frame_count; ++f) {
      float left = plan.master_connected[0] ? master[0][f] : 0.0f;
      float right = plan.master_connected[1] ? master[1][f] : 0.0f;
      if (plan.master_connected[0] && !plan.master_connected[1]) right = left;
      else if (!plan.master_connected[0] && plan.master_connected[1]) left = right;
      interleaved[2U * f] = SafeMaster(left * plan.master_gain);
      interleaved[2U * f + 1U] = SafeMaster(right * plan.master_gain);
    }
    return true;
  }

  std::uint32_t ActiveRevision() const {
    return initialized ? plans[active_index].revision : 0U;
  }

  int FindActiveState(std::uint32_t id) {
    const PatchPlan& plan = plans[active_index];
    for (std::size_t i = 0U; i < plan.module_count; ++i)
      if (plan.modules[i].id == id) return plan.modules[i].state_slot;
    return -1;
  }
};

RackContext g_context;

}  // namespace

extern "C" {

std::uint32_t goho_rack_011_abi_version() {
  return 2U;
}

std::uint32_t goho_rack_011_create(std::uint32_t sample_rate) {
  if (g_context.initialized || !g_context.Init(sample_rate)) return 0U;
  return 1U;
}

std::int32_t goho_rack_011_destroy(std::uint32_t handle) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  g_context.initialized = false;
  g_context.patch_open = g_context.patch_pending = false;
  for (ModuleState& state : g_context.states) {
    state.active = false;
    state.allocated = false;
    state.initialized = false;
    state.beads_slot = -1;
  }
  for (BeadsState& state : g_context.beads) {
    state.active = false;
    state.allocated = false;
    state.initialized = false;
  }
  return GOHO_RACK_011_OK;
}

std::int32_t goho_rack_011_begin_patch(std::uint32_t handle) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  if (g_context.patch_pending) return GOHO_RACK_011_BUSY;
  return g_context.Begin() ? GOHO_RACK_011_OK : GOHO_RACK_011_BUSY;
}

std::int32_t goho_rack_011_clear_modules(std::uint32_t handle) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  if (!g_context.patch_open) return GOHO_RACK_011_INVALID_ARGUMENT;
  g_context.Clear();
  return GOHO_RACK_011_OK;
}

std::int32_t goho_rack_011_add_module(std::uint32_t handle,
    std::uint32_t instance_id, std::uint32_t module_type,
    const float* parameters, std::uint32_t parameter_count) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  if (!g_context.AddModule(instance_id, module_type, parameters, parameter_count))
    return GOHO_RACK_011_INVALID_ARGUMENT;
  return GOHO_RACK_011_OK;
}

std::int32_t goho_rack_011_connect_audio(std::uint32_t handle,
    std::uint32_t source_instance, std::uint32_t source_port,
    std::uint32_t destination_instance, std::uint32_t destination_port) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  return g_context.Connect(source_instance, source_port, destination_instance,
      destination_port, false, GOHO_RACK_011_SIGNAL_AUDIO) ? GOHO_RACK_011_OK : GOHO_RACK_011_INVALID_ARGUMENT;
}

std::int32_t goho_rack_011_connect_typed(std::uint32_t handle,
    std::uint32_t source_instance, std::uint32_t source_port,
    std::uint32_t destination_instance, std::uint32_t destination_port,
    std::uint32_t signal_kind) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  return g_context.Connect(source_instance, source_port, destination_instance,
      destination_port, false, signal_kind) ? GOHO_RACK_011_OK
      : GOHO_RACK_011_INVALID_ARGUMENT;
}

std::int32_t goho_rack_011_connect_master(std::uint32_t handle,
    std::uint32_t source_instance, std::uint32_t source_port,
    std::uint32_t master_port) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  return g_context.Connect(source_instance, source_port, 0U, master_port, true,
      GOHO_RACK_011_SIGNAL_AUDIO) ? GOHO_RACK_011_OK : GOHO_RACK_011_INVALID_ARGUMENT;
}

std::int32_t goho_rack_011_set_master_gain(std::uint32_t handle, float gain) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  if (!g_context.patch_open || !IsFiniteRange(gain, 0.0f, kMaxMasterGain))
    return GOHO_RACK_011_INVALID_ARGUMENT;
  g_context.draft.master_gain = gain;
  return GOHO_RACK_011_OK;
}

std::int32_t goho_rack_011_trigger_module(std::uint32_t handle,
    std::uint32_t instance_id) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  const int slot = g_context.FindActiveState(instance_id);
  if (slot < 0) return GOHO_RACK_011_INVALID_ARGUMENT;
  const std::uint32_t type = g_context.states[slot].type;
  if (type == GOHO_RACK_011_MODULE_BEADS) {
    const std::int32_t beads_slot = g_context.states[slot].beads_slot;
    if (beads_slot < 0 ||
        static_cast<std::size_t>(beads_slot) >= kBeadsStatePoolSize)
      return GOHO_RACK_011_INVALID_ARGUMENT;
    g_context.beads[beads_slot].pending_trigger = true;
    return GOHO_RACK_011_OK;
  }
  if (type != GOHO_RACK_011_MODULE_RINGS && type != GOHO_RACK_011_MODULE_CLOUDS)
    return GOHO_RACK_011_INVALID_ARGUMENT;
  g_context.states[slot].pending_trigger = true;
  return GOHO_RACK_011_OK;
}

std::int32_t goho_rack_011_custom_clear(std::uint32_t handle,
    std::uint32_t instance_id) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  return g_context.CustomClear(instance_id) ? GOHO_RACK_011_OK
      : GOHO_RACK_011_INVALID_ARGUMENT;
}

std::int32_t goho_rack_011_custom_add_node_v2(std::uint32_t handle,
    std::uint32_t instance_id, std::uint32_t node_id, std::uint32_t node_type,
    const float* parameters, std::uint32_t parameter_count) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  return g_context.CustomAddNode(instance_id, node_id, node_type, parameters,
      parameter_count) ? GOHO_RACK_011_OK : GOHO_RACK_011_INVALID_ARGUMENT;
}

std::int32_t goho_rack_011_custom_connect_v2(std::uint32_t handle,
    std::uint32_t instance_id, std::uint32_t source_node_id,
    std::uint32_t source_port_id, std::uint32_t destination_node_id,
    std::uint32_t destination_port_id) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  return g_context.CustomConnect(instance_id, source_node_id, source_port_id,
      destination_node_id, destination_port_id) ? GOHO_RACK_011_OK
      : GOHO_RACK_011_INVALID_ARGUMENT;
}

std::int32_t goho_rack_011_commit_patch(std::uint32_t handle) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  if (!g_context.patch_open || g_context.patch_pending) return GOHO_RACK_011_BUSY;
  const std::uint32_t candidate = 1U - g_context.active_index;
  if (!g_context.Compile(&g_context.plans[candidate]))
    return GOHO_RACK_011_INVALID_GRAPH;
  g_context.pending_index = candidate;
  g_context.patch_pending = true;
  g_context.patch_open = false;
  return GOHO_RACK_011_OK;
}

std::uint32_t goho_rack_011_active_revision(std::uint32_t handle) {
  return handle == 1U ? g_context.ActiveRevision() : 0U;
}

std::int32_t goho_rack_011_process(std::uint32_t handle,
    float* interleaved_stereo, std::uint32_t frames) {
  if (handle != 1U || !g_context.initialized) return GOHO_RACK_011_INVALID_HANDLE;
  if (frames > GOHO_RACK_011_MAX_FRAMES ||
      (frames > 0U && interleaved_stereo == nullptr))
    return GOHO_RACK_011_INVALID_ARGUMENT;
  return g_context.Process(interleaved_stereo, frames) ? GOHO_RACK_011_OK
      : GOHO_RACK_011_INIT_FAILED;
}

std::uint32_t goho_rack_011_context_bytes() {
  return static_cast<std::uint32_t>(sizeof(RackContext));
}

std::uint32_t goho_rack_011_context_pool_bytes() {
  return static_cast<std::uint32_t>(sizeof(g_context));
}

}  // extern "C"
