# GOHO University Web

GOHO University 产品与在线硬件工具的第一版静态网页原型。

## 当前内容

- 产品入口页：U Modules、VST Plugins、Small Software、Web Tools
- WebUSB 授权设备列表、BIN/HEX 固件文件选择、STM32 DfuSe DFU 烧录
- GOHO UPDATE 虚拟磁盘烧录：首次绑定一次固定卷标 `GOHO UPDATE`；一键自动寻找 GOHO CDC、发送 `XXX`，并自动连接虚拟磁盘；可提前选择或拖入 application-only `.BIN`
- Web Serial 授权 CDC/串口设备列表、Start/Stop、TXT/HEX 接收与发送、LF/CRLF 行尾
- Web Audio USB 声卡监听：检测输入通道数，使用互斥的 MONO / STEREO 通道滚轮选择；选择后自动监听，默认音量 33%，支持 Mute；单声道复制到左右输出，双声道分别送到左右输出。
- USB 声卡控制：通过 GOHO CDC 自动发送 `USB`、`LINE`、`SYNTH`、`OFF`；`REV 0..100` 使用滑条发送混响命令；可选择系统默认或其他声音输出设备（浏览器需支持 Web Audio `setSinkId`）。
- BLE MIDI：通过 Web Bluetooth 搜索“HOHO 蓝牙设备”，发送 MIDI Start/Stop、MIDI Clock 和 CC1 Tempo。
- ESP32 Link 桥接：网页通过 BLE 读取/控制 ESP32 内部的 Ableton Link 状态；网页本身不是原生 Ableton Link Peer。
- ESP32 WiFi 配置：可在 BLE 连接后扫描 WiFi、选择网络、输入密码并保存到 ESP32 NVS，设备随后自动尝试连接。
- 3D 世界切换：宇宙、微生物、量子、Matrix、野生动物、工作桌、合成器、玩具、工作台、史前生态和电影感宇宙。

> DFU 当前按项目现有 `dfu-util -a 0 -s 0x08000000:leave -D ...` 流程实现：支持 STM32 DfuSe 接口、Flash 擦除、分块写入、HEX 地址记录和完成后重启。实际硬件仍需连接测试；如果设备不是 STM32 DfuSe，需要单独适配协议。

> 虚拟磁盘对应 `bootloader_no_wav/usb_msc_official.cc`：卷标是 `GOHO UPDATE`，FAT12 RAM disk 总容量 512 KiB，根目录用 `UPDATE.BIN` 写入；bootloader 接受任意 `.BIN` 但随后按 application vector table 校验，因此 bootloader + application combo 应继续使用 DFU，不要拖进虚拟磁盘。浏览器安全策略不允许网页枚举所有系统磁盘，所以首次仍需手动绑定一次；绑定句柄保存在浏览器本地。之后网页每隔约 1.6 秒检查这个授权句柄，检测到手动进入或通过 CDC 进入的 `GOHO UPDATE` 后都会显示已连接。浏览器撤销读写授权时，需要重新授权。

> ESP32 WiFi 配置通过现有 BLE MIDI Service 下的自定义 Link Bridge Characteristic 传输。当前协议没有强制 BLE 配对/加密，正式发布前不要把它当成高安全性的 WiFi 配网通道。

## 本地预览

```bash
cd GOHO_Web
python3 -m http.server 4173
```

然后打开 <http://localhost:4173>。Web Serial/WebUSB 需要 HTTPS 或 localhost，并且主要支持 Chromium 系浏览器。

## Public firmware catalog

The DFU panel reads the public catalog from:

`https://github.com/chenhaoyt2025/GOHO-firmware`

Add fixed bootloaders under `bootloaders/`, firmware images under `firmware/`, and update `firmware-manifest.json`. The page fetches the manifest once when it opens; reopening the page loads the latest list. The `GOHO` bootloader menu lists the two newest distinct Bootloader versions, newest first, and both online and local choices stay disabled until a standard DFU interface is detected. The virtual-disk panel keeps application-only BIN entries visible at all times; writing an online or local APP requires `GOHO UPDATE` to be mounted, and an online APP is written as `UPDATE.BIN`.


## Image assets

Shared PNG artwork is stored in `assets/images/`: `GIFT.png`, `goho-cat.png`, and `bigsystem.png` (System Big System background).

## Generated music live-coding direction

The 10 generated tracks now expose their arrangement and XY-art functions in the background-audio code view. The first Edit pass safely applies per-track BPM (40–220) and semitone transpose (−24…+24) changes while preserving the current bar/step; values are stored in browser local storage. The longer-term goal is to let users edit the musical code itself (notes, rhythm, timbre and visual formulas) and apply changes at a musical boundary without restarting playback. Keep that as a separate extension of this editor; do not evaluate arbitrary pasted JavaScript or change the existing GIFT/USB-priority routing.
