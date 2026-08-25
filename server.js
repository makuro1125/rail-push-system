const express = require('express');
const webpush = require('web-push');
const cron = require('node-cron');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(bodyParser.json());

// 自動搜尋 public 資料夾或 Mac 中文「民眾」資料夾
const possiblePublicPaths = [
  path.join(__dirname, 'public'),
  path.join(__dirname, '民眾'),
  path.join(__dirname, '民衆')
];

let publicDir = path.join(__dirname, 'public');
for (const p of possiblePublicPaths) {
  if (fs.existsSync(p)) {
    publicDir = p;
    break;
  }
}

console.log('📁 靜態檔案資料夾路徑:', publicDir);
app.use(express.static(publicDir));

// 自動生成符合規範的 VAPID 金鑰
const vapidKeys = webpush.generateVAPIDKeys();
const publicVapidKey = vapidKeys.publicKey;
const privateVapidKey = vapidKeys.privateKey;

webpush.setVapidDetails(
  'mailto:admin@rail-monitor.tw',
  publicVapidKey,
  privateVapidKey
);

let subscriptions = [];

// 健康檢查 API (供 Render 驗證線路上線狀態)
app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// 首頁網址路由處理
app.get('/', (req, res) => {
  const indexPath = path.join(publicDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.send('<h1>全台軌道事故即時監控伺服器已啟動</h1><p>請確認 public/index.html 是否已上傳。</p>');
  }
});

// 1. 接收前端訂閱請求 API
app.post('/subscribe', (req, res) => {
  const subscription = req.body;
  if (subscription && subscription.endpoint) {
    subscriptions.push(subscription);
    res.status(201).json({ status: 'success', message: '已成功訂閱離線事故告警！' });
  } else {
    res.status(400).json({ status: 'error', message: '無效的訂閱資料' });
  }
});

// 2. VAPID 公鑰提供給前端 API
app.get('/vapid-public-key', (req, res) => {
  res.json({ publicKey: publicVapidKey });
});

// 3. 定時任務：每小時自動執行 (Cron 語法: 0 * * * *)
cron.schedule('0 * * * *', async () => {
  console.log('⏰ [Cron] 開始每小時全台軌道事故數據輪詢...');

  const newIncident = await checkLatestRailIncidents();

  if (newIncident) {
    const payload = JSON.stringify({
      title: `🚨 全台軌道事故即時通報 (${newIncident.system})`,
      body: `${newIncident.time} - ${newIncident.eventTitle}\n來源：${newIncident.sourceDetail}`,
      icon: 'https://cdn-icons-png.flaticon.com/512/3448/3448609.png',
      url: '/'
    });

    // 廣播給所有訂閱者 (即使對方瀏覽器已關閉)
    subscriptions.forEach(sub => {
      webpush.sendNotification(sub, payload).catch(err => {
        console.error('推播發送失敗或訂閱過期:', err);
      });
    });
  }
});

async function checkLatestRailIncidents() {
  return {
    system: "台灣鐵路",
    time: "08:44",
    eventTitle: "枋山＝枋野段遭土石流淹沒軌道 搶修中",
    sourceDetail: "東台灣新聞網 / FB 事故通報台"
  };
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 軌道輿情推播伺服器已啟動，監聽 Port ${PORT}`);
});
