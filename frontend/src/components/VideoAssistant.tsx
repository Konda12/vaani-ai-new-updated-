import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Copy,
  Link2,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  Users,
  Video,
  VideoOff,
  Wifi,
} from "lucide-react";

const makeRoom = () => Math.random().toString(36).slice(2, 8).toUpperCase();

interface SignalingMessage {
  type: "peer-joined" | "offer" | "answer" | "ice" | "peer-left" | "hangup";
  offer?: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export function VideoAssistant() {
  const [room, setRoom] = useState<string>(makeRoom);
  const [joined, setJoined] = useState(false);
  const [callActive, setCallActive] = useState(false);
  const [status, setStatus] = useState("Create a room or enter a customer room code.");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [localReady, setLocalReady] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);

  const localVideo = useRef<HTMLVideoElement | null>(null);
  const remoteVideo = useRef<HTMLVideoElement | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const pendingCandidates = useRef<RTCIceCandidate[]>([]);
  const joinedRef = useRef(false);

  const send = (data: SignalingMessage) => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify(data));
    }
  };

  const makePeer = (): RTCPeerConnection => {
    if (pc.current) return pc.current;
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    pc.current = peer;
    setCallActive(true);

    localStream.current?.getTracks().forEach((track) => {
      if (localStream.current) {
        peer.addTrack(track, localStream.current);
      }
    });

    peer.ontrack = (event) => {
      if (remoteVideo.current && event.streams[0]) {
        remoteVideo.current.srcObject = event.streams[0];
      }
      setRemoteReady(true);
      setStatus("Connected — video assistance is live.");
    };

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        send({ type: "ice", candidate: event.candidate.toJSON() });
      }
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") {
        setStatus("Connected — video assistance is live.");
      }
      if (peer.connectionState === "disconnected" || peer.connectionState === "failed") {
        setStatus("Connection interrupted. Check your network or rejoin the room.");
      }
    };

    return peer;
  };

  const startMedia = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera/microphone access requires HTTPS or localhost and a supported browser.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localStream.current = stream;
    if (localVideo.current) {
      localVideo.current.srcObject = stream;
    }
    setLocalReady(true);
    return stream;
  };

  const joinRoom = async () => {
    try {
      const cleanRoom = room.trim().toUpperCase();
      if (!cleanRoom) {
        setStatus("Enter a valid room code.");
        return;
      }
      setStatus("Requesting camera and microphone permission…");
      await startMedia();

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws/video/${encodeURIComponent(cleanRoom)}`);
      ws.current = socket;

      socket.onopen = () => {
        joinedRef.current = true;
        setJoined(true);
        setStatus(`Joined room ${cleanRoom}. Share the room code with the other participant.`);
      };

      socket.onmessage = async (event) => {
        const message = JSON.parse(String(event.data)) as SignalingMessage;
        try {
          if (message.type === "peer-joined") {
            setStatus("Another participant joined. They can start the call.");
          }
          if (message.type === "offer" && message.offer) {
            const peer = makePeer();
            await peer.setRemoteDescription(message.offer);
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            send({ type: "answer", answer });
            for (const candidate of pendingCandidates.current) {
              await peer.addIceCandidate(candidate);
            }
            pendingCandidates.current = [];
            setStatus("Answer sent. Connecting video…");
          }
          if (message.type === "answer" && message.answer && pc.current) {
            await pc.current.setRemoteDescription(message.answer);
            for (const candidate of pendingCandidates.current) {
              await pc.current.addIceCandidate(candidate);
            }
            pendingCandidates.current = [];
          }
          if (message.type === "ice" && message.candidate) {
            const candidate = new RTCIceCandidate(message.candidate);
            if (pc.current?.remoteDescription) {
              await pc.current.addIceCandidate(candidate);
            } else {
              pendingCandidates.current.push(candidate);
            }
          }
          if (message.type === "peer-left" || message.type === "hangup") {
            setRemoteReady(false);
            if (remoteVideo.current) {
              remoteVideo.current.srcObject = null;
            }
            setStatus("The other participant left the call.");
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Unknown signaling error";
          setStatus(`Call setup error: ${msg}`);
        }
      };

      socket.onerror = () => setStatus("Could not connect to the video signaling server.");
      socket.onclose = () => {
        if (joinedRef.current) {
          setStatus("Video room disconnected.");
        }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not start video.";
      setStatus(msg);
    }
  };

  const startCall = async () => {
    try {
      if (!joined) {
        setStatus("Join a room first.");
        return;
      }
      const peer = makePeer();
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      send({ type: "offer", offer });
      setStatus("Calling the other participant… Ask them to join the same room code.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown call error";
      setStatus(`Unable to start call: ${msg}`);
    }
  };

  const leave = () => {
    send({ type: "hangup" });
    joinedRef.current = false;
    ws.current?.close();
    ws.current = null;
    pc.current?.close();
    pc.current = null;
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    screenStream.current?.getTracks().forEach((track) => track.stop());
    screenStream.current = null;
    pendingCandidates.current = [];
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
    setLocalReady(false);
    setRemoteReady(false);
    setJoined(false);
    setCallActive(false);
    setMuted(false);
    setCameraOff(false);
    setSharing(false);
    setStatus("You left the video room.");
  };

  const toggleMic = () => {
    const next = !muted;
    localStream.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCamera = () => {
    const next = !cameraOff;
    localStream.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  };

  const shareScreen = async () => {
    try {
      if (!pc.current) {
        setStatus("Start a call before sharing your screen.");
        return;
      }
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStream.current = screen;
      const sender = pc.current.getSenders().find((s) => s.track?.kind === "video");
      if (sender && screen.getVideoTracks()[0]) {
        await sender.replaceTrack(screen.getVideoTracks()[0]);
      }
      if (localVideo.current) {
        localVideo.current.srcObject = screen;
      }
      setSharing(true);
      const track = screen.getVideoTracks()[0];
      if (track) {
        track.onended = async () => {
          const camera = localStream.current?.getVideoTracks()[0];
          if (camera && sender) {
            await sender.replaceTrack(camera);
          }
          if (localVideo.current) {
            localVideo.current.srcObject = localStream.current;
          }
          setSharing(false);
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Screen share cancelled";
      setStatus(`Screen sharing unavailable: ${msg}`);
    }
  };

  const copyRoom = async () => {
    try {
      await navigator.clipboard.writeText(room);
      setStatus("Room code copied. Send it to your customer.");
    } catch {
      setStatus(`Share this room code with your customer: ${room}`);
    }
  };

  useEffect(() => {
    return () => {
      joinedRef.current = false;
      ws.current?.close();
      pc.current?.close();
      localStream.current?.getTracks().forEach((t) => t.stop());
      screenStream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="video-assistant">
      <div className="video-intro">
        <div className="video-icon">
          <Video size={22} />
        </div>
        <div>
          <span className="eyebrow">CUSTOMER SUPPORT</span>
          <h2>Live video assistance</h2>
          <p>Help customers with product questions, order issues and in-store support.</p>
        </div>
        <span className={`video-state ${joined ? "online" : ""}`}>
          <i />
          {joined ? "Room joined" : "Not connected"}
        </span>
      </div>

      <div className="video-grid">
        <div className="video-tile">
          <video className={remoteReady ? "active" : ""} ref={remoteVideo} autoPlay playsInline />
          <div className="video-placeholder">
            <Users size={30} />
            <b>Customer video</b>
            <small>Waiting for the other participant</small>
          </div>
          <span className="video-label">CUSTOMER</span>
        </div>

        <div className="video-tile local">
          <video className={localReady ? "active" : ""} ref={localVideo} autoPlay muted playsInline />
          <div className="video-placeholder">
            <Camera size={28} />
            <b>Your camera preview</b>
            <small>Camera preview appears after joining</small>
          </div>
          <span className="video-label">YOU · SHOPKEEPER</span>
        </div>
      </div>

      <div className="video-controls">
        <button className="video-control" onClick={toggleMic} disabled={!joined}>
          {muted ? <MicOff /> : <Mic />}
          {muted ? "Unmute" : "Mute"}
        </button>
        <button className="video-control" onClick={toggleCamera} disabled={!joined}>
          {cameraOff ? <VideoOff /> : <Video />}
          {cameraOff ? "Camera on" : "Camera off"}
        </button>
        <button className="video-control" onClick={() => void shareScreen()} disabled={!joined || !callActive}>
          <MonitorUp />
          {sharing ? "Sharing screen" : "Share screen"}
        </button>
        <button className="video-control danger" onClick={leave} disabled={!joined}>
          <Phone />
          Leave room
        </button>
      </div>

      <div className="video-room card">
        <div>
          <h3>
            <Link2 size={16} /> Private room code
          </h3>
          <p>Create a room, then share its code with your customer. Both participants must use this app&apos;s address.</p>
        </div>
        <div className="room-actions">
          <input
            aria-label="Video room code"
            value={room}
            onChange={(e) => setRoom(e.target.value.toUpperCase())}
            disabled={joined}
          />
          <button className="btn-ghost" type="button" onClick={() => void copyRoom()}>
            <Copy size={14} /> Copy
          </button>
          <button className="btn-primary" type="button" onClick={() => void joinRoom()} disabled={joined}>
            <Video size={15} /> Join room
          </button>
        </div>
        <button className="call-button" type="button" onClick={() => void startCall()} disabled={!joined}>
          <Phone size={16} /> Start video call
        </button>
      </div>

      <div className="video-status">
        <Wifi size={16} />
        <span>{status}</span>
      </div>

      <div className="video-note">
        <b>Privacy &amp; setup</b>
        <p>
          Video and audio are peer-to-peer using WebRTC; the server relays call setup messages only and does not record
          media. Camera and microphone permissions are required. Use localhost for testing or HTTPS/WSS for deployment.
          For production, add authenticated room access and a TURN server for networks that block direct peer
          connections.
        </p>
      </div>
    </div>
  );
}
