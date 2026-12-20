// Generates small, self-authored classic-pcap fixture files for testing
// server/pcap/parser.ts. These are synthetic Ethernet+IPv4+TCP/UDP packets
// with made-up addresses (TEST-NET-1, RFC 5737) — not a capture of any real
// traffic. Run with: node attached_assets/samples/generate-fixtures.mjs

import { writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));

const MAGIC_MICRO_LE = 0xa1b2c3d4;

function buildGlobalHeader(linkType) {
  const header = Buffer.alloc(24);
  header.writeUInt32LE(MAGIC_MICRO_LE, 0);
  header.writeUInt16LE(2, 4); // version major
  header.writeUInt16LE(4, 6); // version minor
  header.writeInt32LE(0, 8); // thiszone
  header.writeUInt32LE(0, 12); // sigfigs
  header.writeUInt32LE(65535, 16); // snaplen
  header.writeUInt32LE(linkType, 20); // network (1 = Ethernet)
  return header;
}

function ipToBytes(ip) {
  return Buffer.from(ip.split(".").map(Number));
}

function buildEthernetFrame({ srcMac, dstMac, srcIp, dstIp, srcPort, dstPort, protocol, payloadSize }) {
  const payload = Buffer.alloc(payloadSize, 0x41); // 'A' filler bytes

  const l4Header = Buffer.alloc(protocol === "UDP" ? 8 : 20);
  l4Header.writeUInt16BE(srcPort, 0);
  l4Header.writeUInt16BE(dstPort, 2);
  if (protocol === "UDP") {
    l4Header.writeUInt16BE(l4Header.length + payload.length, 4); // length
    l4Header.writeUInt16BE(0, 6); // checksum (unused by the parser)
  } else {
    // TCP: minimal header, no options. Data offset = 5 (20 bytes), flags = ACK.
    l4Header.writeUInt32BE(1, 4); // seq
    l4Header.writeUInt32BE(0, 8); // ack
    l4Header.writeUInt8(0x50, 12); // data offset (5 << 4)
    l4Header.writeUInt8(0x10, 13); // flags: ACK
    l4Header.writeUInt16BE(65535, 14); // window
    l4Header.writeUInt16BE(0, 16); // checksum
    l4Header.writeUInt16BE(0, 18); // urgent pointer
  }

  const ipTotalLength = 20 + l4Header.length + payload.length;
  const ipHeader = Buffer.alloc(20);
  ipHeader.writeUInt8(0x45, 0); // version 4, IHL 5
  ipHeader.writeUInt8(0, 1); // DSCP/ECN
  ipHeader.writeUInt16BE(ipTotalLength, 2);
  ipHeader.writeUInt16BE(0, 4); // identification
  ipHeader.writeUInt16BE(0, 6); // flags/fragment offset
  ipHeader.writeUInt8(64, 8); // TTL
  ipHeader.writeUInt8(protocol === "UDP" ? 17 : 6, 9); // protocol
  ipHeader.writeUInt16BE(0, 10); // header checksum (unused by the parser)
  ipToBytes(srcIp).copy(ipHeader, 12);
  ipToBytes(dstIp).copy(ipHeader, 16);

  const ethHeader = Buffer.alloc(14);
  Buffer.from(dstMac.split(":").map((b) => parseInt(b, 16))).copy(ethHeader, 0);
  Buffer.from(srcMac.split(":").map((b) => parseInt(b, 16))).copy(ethHeader, 6);
  ethHeader.writeUInt16BE(0x0800, 12); // EtherType: IPv4

  return Buffer.concat([ethHeader, ipHeader, l4Header, payload]);
}

function buildPcap(packets) {
  const chunks = [buildGlobalHeader(1)];
  for (const pkt of packets) {
    const frame = buildEthernetFrame(pkt);
    const recordHeader = Buffer.alloc(16);
    recordHeader.writeUInt32LE(pkt.tsSec, 0);
    recordHeader.writeUInt32LE(pkt.tsUsec, 4);
    recordHeader.writeUInt32LE(frame.length, 8); // captured length
    recordHeader.writeUInt32LE(frame.length, 12); // original length
    chunks.push(recordHeader, frame);
  }
  return Buffer.concat(chunks);
}

// Fixture 1: 25 packets, a simple HTTP-like TCP exchange over ~4 seconds,
// alternating directions, varying payload sizes.
function makeHttpLikeFixture() {
  const packets = [];
  let tsSec = 1_700_000_000;
  let tsUsec = 0;
  const sizes = [0, 0, 512, 0, 1200, 0, 64, 0, 800, 0, 1460, 0, 200, 0, 40, 0, 900, 0, 1100, 0, 300, 0, 64, 0, 1460];

  for (let i = 0; i < sizes.length; i++) {
    const outbound = i % 2 === 0;
    packets.push({
      tsSec,
      tsUsec,
      srcMac: "02:00:00:00:00:01",
      dstMac: "02:00:00:00:00:02",
      srcIp: outbound ? "203.0.113.10" : "203.0.113.20",
      dstIp: outbound ? "203.0.113.20" : "203.0.113.10",
      srcPort: outbound ? 51000 + i : 80,
      dstPort: outbound ? 80 : 51000 + i,
      protocol: "TCP",
      payloadSize: sizes[i],
    });
    tsUsec += 150_000 + Math.floor(Math.random() * 20_000);
    if (tsUsec >= 1_000_000) {
      tsSec += 1;
      tsUsec -= 1_000_000;
    }
  }
  return packets;
}

// Fixture 2: 12 UDP packets, constant small size, evenly spaced — a
// different protocol/shape for the dual-vantage correlation work.
function makeUdpFixture() {
  const packets = [];
  let tsSec = 1_700_000_100;
  let tsUsec = 0;
  for (let i = 0; i < 12; i++) {
    packets.push({
      tsSec,
      tsUsec,
      srcMac: "02:00:00:00:00:03",
      dstMac: "02:00:00:00:00:04",
      srcIp: "198.51.100.5",
      dstIp: "198.51.100.6",
      srcPort: 6000,
      dstPort: 53,
      protocol: "UDP",
      payloadSize: 64,
    });
    tsUsec += 500_000;
    if (tsUsec >= 1_000_000) {
      tsSec += 1;
      tsUsec -= 1_000_000;
    }
  }
  return packets;
}

const httpPackets = makeHttpLikeFixture();
const udpPackets = makeUdpFixture();

writeFileSync(join(__dirname, "sample-tcp-http.pcap"), buildPcap(httpPackets));
writeFileSync(join(__dirname, "sample-udp.pcap"), buildPcap(udpPackets));

console.log(`sample-tcp-http.pcap: ${httpPackets.length} packets`);
console.log(`sample-udp.pcap: ${udpPackets.length} packets`);
