let audioCtx = null;
let analyser = null;
let dataArray = null;

let frames = [];
let collecting = false;

// เก็บข้อมูลทั้ง 4 จุด (0:DJ, 1:CENTER, 2:BACK, 3:SIDE)
let points = Array(4).fill(null);
let finalData = null;
let calibrationOffset = null;

// ==========================================
// 1. INITIALIZATION & CAPTURE
// ==========================================

async function initAudio() {
  if (audioCtx) return;

  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContext();
    
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const source = audioCtx.createMediaStreamSource(stream);

    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;

    source.connect(analyser);
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
  } catch (err) {
    alert("ไม่สามารถเข้าถึงไมโครโฟนได้: " + err.message);
  }
}

async function startCapture() {
  await initAudio();

  frames = [];
  collecting = true;

  let time = 10;
  document.getElementById("status").innerText = "REC 10s";

  const timer = setInterval(() => {
    time--;
    document.getElementById("status").innerText = "REC " + time + "s";

    if (time <= 0) {
      clearInterval(timer);
      collecting = false;
      document.getElementById("status").innerText = "DONE → SAVE";
    }
  }, 1000);

  captureLoop();
}

function captureLoop() {
  if (!collecting) return;

  analyser.getByteFrequencyData(dataArray);
  frames.push(new Float32Array(dataArray));

  updateRMS(dataArray);
  draw(dataArray, false);

  requestAnimationFrame(captureLoop);
}

// ==========================================
// 2. DATA PROCESSING & SAVING
// ==========================================

function savePoint() {
  if (frames.length === 0) return alert("ไม่มีข้อมูล กรุณากด START ก่อน");

  let cleaned = trimFrames(frames);
  let med = medianFFT(cleaned);

  let idx = document.getElementById("point").value;
  points[idx] = med;

  alert("บันทึกข้อมูลจุดที่ " + (parseInt(idx) + 1) + " สำเร็จ");
}

function finalize() {
  let valid = points.filter(p => p !== null);
  if (valid.length === 0) return alert("ยังไม่ได้บันทึกข้อมูลใดๆ");

  let avg = averageFFT(valid);

  if (calibrationOffset) {
    avg = avg.map((v, i) => Math.max(v - calibrationOffset[i], 0));
  }

  finalData = finalData
    ? avg.map((v, i) => finalData[i] * 0.7 + v * 0.3)
    : avg;

  draw(finalData, true);
  document.getElementById("status").innerText = "FINAL READY";
}

function calibrate() {
  if (frames.length === 0) return alert("กรุณากด START เพื่อวัดเสียงก่อนทำ Calibration");
  
  calibrationOffset = medianFFT(frames);
  alert("บันทึกค่า Calibration สำเร็จ");
}

// ==========================================
// 3. JSON EXPORT & IMPORT
// ==========================================

function exportJSON() {
  let exportData = {
    timestamp: Date.now(),
    points: points.map(p => p ? Array.from(p) : null),
    final: finalData ? Array.from(finalData) : null,
    calibration: calibrationOffset ? Array.from(calibrationOffset) : null
  };

  let blob = new Blob([JSON.stringify(exportData)], { type: "application/json" });
  let url = URL.createObjectURL(blob);

  let a = document.createElement("a");
  a.href = url;
  a.download = "club_meter.json";
  a.click();
}

function importJSON(file) {
  if (!file) return;

  let reader = new FileReader();
  reader.onload = function(e) {
    try {
      let importedData = JSON.parse(e.target.result);

      points = importedData.points.map(p => p ? new Float32Array(p) : null);
      finalData = importedData.final ? new Float32Array(importedData.final) : null;
      calibrationOffset = importedData.calibration ? new Float32Array(importedData.calibration) : null;

      resizeCanvas();
      if (finalData) draw(finalData, true);
      alert("โหลดข้อมูลสำเร็จ");
      
      // รีเซ็ต input file ให้สามารถเลือกไฟล์เดิมได้อีกครั้งถ้าต้องการ
      document.getElementById('fileInput').value = ""; 
    } catch (err) {
      alert("ไฟล์ JSON ไม่ถูกต้อง");
    }
  };

  reader.readAsText(file);
}

// ==========================================
// 4. DIGITAL SIGNAL PROCESSING (DSP)
// ==========================================

function medianFFT(arr) {
  let size = arr[0].length;
  let res = new Float32Array(size);

  for (let i = 0; i < size; i++) {
    let vals = arr.map(a => a[i]).sort((a, b) => a - b);
    res[i] = vals[Math.floor(vals.length / 2)];
  }
  return res;
}

function averageFFT(arr) {
  let size = arr[0].length;
  let res = new Float32Array(size);

  for (let i = 0; i < size; i++) {
    res[i] = arr.reduce((s, a) => s + a[i], 0) / arr.length;
  }
  return res;
}

function trimFrames(arr) {
  let len = arr.length;
  return arr.slice(Math.floor(len * 0.1), Math.floor(len * 0.9));
}

function updateRMS(data) {
  let sum = 0;
  for (let v of data) sum += v * v;
  let rms = Math.sqrt(sum / data.length);
  document.getElementById("rms").innerText = "RMS: " + rms.toFixed(2);
}

// ==========================================
// 5. CANVAS DRAWING
// ==========================================

function resizeCanvas() {
  const canvas = document.getElementById("canvas");
  if (canvas) {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight || 300;
  }
}

function draw(data, isFinal) {
  const canvas = document.getElementById("canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#111";
  for (let i = 0; i < 10; i++) {
    let y = (canvas.height / 10) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  let gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#ff0000");  
  gradient.addColorStop(0.5, "#ffff00"); 
  gradient.addColorStop(1, "#00ff00");  

  ctx.fillStyle = isFinal ? "#00ffff" : gradient;
  ctx.shadowColor = isFinal ? "#00ffff" : "#00ff88";
  ctx.shadowBlur = 10;

  let N = data.length;
  
  let sampleRate = audioCtx ? audioCtx.sampleRate : 44100;
  let fftSize = analyser ? analyser.fftSize : 2048;

  for (let i = 1; i < N; i++) {
    let freq = i * sampleRate / fftSize;
    let log = Math.log10(freq + 1) / Math.log10(22050); 
    let x = log * canvas.width;

    let val = data[i] / 255;
    let h = val * canvas.height;

    ctx.fillRect(x, canvas.height, 2, -h);
  }

  ctx.shadowBlur = 0;
}

window.onload = () => {
    resizeCanvas();
    // วาดกราฟว่างๆ รอไว้ก่อน
    draw(new Uint8Array(1024), false);
};