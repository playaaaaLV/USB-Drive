#!/bin/bash
set -euo pipefail
mkdir -p /tmp/usb-ffmpeg /tmp/usb-bind build/preview-core
SRC="$PWD/third_party/ffmpeg"
OUT="$PWD/build/preview-core"
tar -xf "$SRC/FFmpeg-FFmpeg-n5.1.3.tar.gz" -C /tmp/usb-ffmpeg --strip-components=1
tar -xf "$SRC/ffmpegwasm-ffmpeg.wasm-f628661cad10d47274d05b2c71448bb843c4a473.tar.gz" -C /tmp/usb-bind --strip-components=1
cp -r /tmp/usb-bind/src /tmp/usb-ffmpeg/src
cd /tmp/usb-ffmpeg
export FFMPEG_ST=yes INSTALL_DIR=/opt CFLAGS='-O3' CXXFLAGS='-O3' LDFLAGS='-O3'
sed 's/emmake make -j$/emmake make -j2/' /tmp/usb-bind/build/ffmpeg.sh > /tmp/usb-configure.sh
bash /tmp/usb-configure.sh \
 --disable-everything --disable-network --disable-iconv \
 --enable-protocol=file \
 --enable-demuxer=mov,matroska,avi,flv,mpegts,mpegvideo,mpegps,asf,rm,ogg,h264,hevc,ivf \
 --enable-parser=h264,hevc,mpeg4video,mpegvideo,vp8,vp9,h263,vc1 \
 --enable-decoder=h264,hevc,mpeg4,mpeg1video,mpeg2video,vp8,vp9,wmv1,wmv2,wmv3,vc1,flv,h263,h263i,vp6,vp6f,vp6a,rv10,rv20,rv30,rv40,mjpeg,png,bmp,rawvideo \
 --enable-encoder=mjpeg --enable-muxer=image2 \
 --enable-filter=scale,format,null,trim,setpts,buffer,buffersink
# Use the existing FFmpeg/WASM entrypoint with an older-browser ABI and no SDL.
sed -e 's/-sWASM_BIGINT/-sWASM_BIGINT=0/' -e '/-sUSE_SDL=2/d' -e '/^  -lpostproc /d' /tmp/usb-bind/build/ffmpeg-wasm.sh > /tmp/usb-link.sh
bash /tmp/usb-link.sh -O3 -sSTACK_SIZE=1048576 -o "$OUT/ffmpeg-core.js"
cp config.h "$OUT/config.h"
cp ffbuild/config.mak "$OUT/config.mak"
sha256sum "$OUT/ffmpeg-core.js" "$OUT/ffmpeg-core.wasm" > "$OUT/SHA256SUMS"



