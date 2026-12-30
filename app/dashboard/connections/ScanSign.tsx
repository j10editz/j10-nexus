"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";

import { bookingSettings } from "@/lib/booking/settings";
import s from "./connections.module.css";

const WIDTH = 1200;
const HEIGHT = 1600;
const FONT = '"Segoe UI", Arial, sans-serif';

/** Draws one centred line and makes it smaller until it fits. */
function line(pen: CanvasRenderingContext2D, text: string, y: number, size: number, weight: number, color: string) {
  let fit = size;
  do pen.font = `${weight} ${fit}px ${FONT}`; while (pen.measureText(text).width > WIDTH - 160 && (fit -= 2) > 28);
  pen.fillStyle = color;
  pen.fillText(text, WIDTH / 2, y, WIDTH - 160);
}

/** A page to print: the customer scans it and the chat opens. Black on white, so any printer works. */
async function drawSign(link: string, business: string, books: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  pen.textAlign = "center";
  line(pen, business, 150, 64, 600, "#4b4456");
  line(pen, books ? "Scan to book or ask" : "Scan to ask us anything", 285, 108, 800, "#120d1c");
  const code = document.createElement("canvas");
  await QRCode.toCanvas(code, link, { width: 860, margin: 2, errorCorrectionLevel: "Q" });
  pen.drawImage(code, (WIDTH - code.width) / 2, 350);
  line(pen, books ? "Escanee para reservar o preguntar" : "Escanee y pregunte lo que quiera", 1320, 62, 600, "#120d1c");
  line(pen, "Point your phone camera at the code", 1410, 42, 400, "#4b4456");
  line(pen, "J10 NEXUS", 1530, 30, 600, "#8f879e");
  return canvas.toDataURL("image/png");
}

export default function ScanSign({ link }: { link: string }) {
  const [sign, setSign] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const response = await fetch("/api/bot/config", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error();
        const image = await drawSign(link, data.config.business_name || data.brandName || data.workspaceName, bookingSettings(data.config.booking).enabled);
        if (current) setSign(image);
      } catch {
        if (current) setFailed(true);
      }
    })();
    return () => {
      current = false;
    };
  }, [link]);

  return (
    <div className={`${s.box} ${s.sign}`}>
      <div>
        <strong>Sign to print</strong>
        <p>{failed ? "The sign did not load. Close this window and open it again." : "For your counter, window, truck or cards. Customers scan it and this chat opens on their phone."}</p>
        {sign && <a className="j10-gold-button" href={sign} download="scan-to-book.png"><Download size={16} /> Download</a>}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn in the browser */}
      {sign && <img src={sign} alt="Sign with a QR code that opens your chat" />}
    </div>
  );
}
