# GNU Backgammon from Debian's sources, without threads: with them every question from Python waits 10 ms.

FROM debian:bookworm-slim
RUN sed -i 's/^Types: deb$/Types: deb deb-src/' /etc/apt/sources.list.d/debian.sources && apt-get update -qq && apt-get install -y -qq --no-install-recommends gnubg-data dpkg-dev build-essential pkg-config libglib2.0-dev python3-dev libreadline-dev bison flex gettext autoconf automake libtool libsqlite3-dev >/dev/null 2>&1
RUN mkdir /s && cd /s && apt-get source -qq gnubg >/dev/null 2>&1 && cd gnubg-* && (./configure --disable-threads --without-gtk --without-board3d --with-python=python3 --disable-cputest --enable-simd=no > /s/conf.log 2>&1; make -j6 > /s/make.log 2>&1; tail -15 /s/conf.log; tail -5 /s/make.log; ls -la gnubg)
