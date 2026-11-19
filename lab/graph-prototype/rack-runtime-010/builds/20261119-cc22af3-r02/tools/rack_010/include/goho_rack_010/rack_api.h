#ifndef GOHO_RACK_010_RACK_API_H_
#define GOHO_RACK_010_RACK_API_H_

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum {
  GOHO_RACK_010_SAMPLE_RATE = 48000,
  GOHO_RACK_010_OK = 0,
  GOHO_RACK_010_INVALID_ARGUMENT = -1,
  GOHO_RACK_010_INVALID_HANDLE = -2,
  GOHO_RACK_010_INVALID_GRAPH = -3,
  GOHO_RACK_010_BUSY = -4,
  GOHO_RACK_010_CAPACITY = -5,
  GOHO_RACK_010_INIT_FAILED = -6,
  GOHO_RACK_010_MAX_MODULES = 10,
  GOHO_RACK_010_MAX_AUDIO_EDGES = 64,
  GOHO_RACK_010_MAX_FRAMES = 512,
  GOHO_RACK_010_MAX_PARAMETERS = 12,
  GOHO_RACK_010_CUSTOM_MAX_NODES = 32,
  GOHO_RACK_010_CUSTOM_MAX_CONNECTIONS = 64,
  GOHO_RACK_010_CUSTOM_MIXER_INPUTS = 4,
};

enum {
  GOHO_RACK_010_MODULE_PLAITS = 1,
  GOHO_RACK_010_MODULE_RINGS = 2,
  GOHO_RACK_010_MODULE_CLOUDS = 3,
  GOHO_RACK_010_MODULE_WARPS = 4,
  GOHO_RACK_010_MODULE_CUSTOM = 5,
};

enum {
  GOHO_RACK_010_PORT_MASTER_L = 0,
  GOHO_RACK_010_PORT_MASTER_R = 1,
};

enum {
  GOHO_RACK_010_CUSTOM_AUDIO_INPUT = 0,
  GOHO_RACK_010_CUSTOM_FILTER_LOWPASS = 1,
  GOHO_RACK_010_CUSTOM_GAIN = 2,
  GOHO_RACK_010_CUSTOM_AUDIO_OUTPUT = 3,
  GOHO_RACK_010_CUSTOM_OSCILLATOR_SINE = 4,
  GOHO_RACK_010_CUSTOM_MIXER = 5,
  GOHO_RACK_010_CUSTOM_REVERB = 6,
};

/** Creates one 48 kHz Rack context. The context owns fixed-size module pools. */
uint32_t goho_rack_010_abi_version(void);
uint32_t goho_rack_010_create(uint32_t sample_rate);
int32_t goho_rack_010_destroy(uint32_t handle);

/** Opens a patch transaction copied from the current active plan. */
int32_t goho_rack_010_begin_patch(uint32_t handle);
int32_t goho_rack_010_clear_modules(uint32_t handle);
/** Adds a module with its type-specific packed parameter array. */
int32_t goho_rack_010_add_module(uint32_t handle, uint32_t instance_id,
                                 uint32_t module_type, const float* parameters,
                                 uint32_t parameter_count);
/** Connects one audio output port to one audio input port; fan-out is allowed. */
int32_t goho_rack_010_connect_audio(uint32_t handle, uint32_t source_instance,
                                    uint32_t source_port,
                                    uint32_t destination_instance,
                                    uint32_t destination_port);
/** Connects a module output to fixed Master L(0) or R(1). */
int32_t goho_rack_010_connect_master(uint32_t handle,
                                    uint32_t source_instance,
                                    uint32_t source_port,
                                    uint32_t master_port);
int32_t goho_rack_010_set_master_gain(uint32_t handle, float gain);
/** Queues one rising-edge trigger for Rings or Clouds without patch rebuild. */
int32_t goho_rack_010_trigger_module(uint32_t handle,
                                     uint32_t instance_id);

int32_t goho_rack_010_custom_clear(uint32_t handle, uint32_t instance_id);
int32_t goho_rack_010_custom_add_node_v2(
    uint32_t handle, uint32_t instance_id, uint32_t node_id,
    uint32_t node_type, const float* parameters, uint32_t parameter_count);
int32_t goho_rack_010_custom_connect_v2(
    uint32_t handle, uint32_t instance_id, uint32_t source_node_id,
    uint32_t source_port_id, uint32_t destination_node_id,
    uint32_t destination_port_id);

/** Accepted patch becomes active only at the next positive process boundary. */
int32_t goho_rack_010_commit_patch(uint32_t handle);
uint32_t goho_rack_010_active_revision(uint32_t handle);
/** Renders planar stereo output interleaved as L,R. frames must be <=512. */
int32_t goho_rack_010_process(uint32_t handle, float* interleaved_stereo,
                             uint32_t frames);
uint32_t goho_rack_010_context_bytes(void);
uint32_t goho_rack_010_context_pool_bytes(void);

#ifdef __cplusplus
}
#endif

#endif
