const express = require('express');
const webpush = require('web-push');
const cron = require('node-cron');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(bodyParser.json());

// 自動偵測資料夾名稱 (相容 public 與 Mac 翻譯的 民眾 資料夾)
let staticDir = path.join(__dirname, 'public');
if (!fs.existsSync(staticDir)) {
  if (fs.existsSync(path.join(__dirname, '民眾'))) {
    staticDir = path.join(__dirname, '民眾');
  }
}
app.use(express.static(staticDir));

// 自動生成符合標準的 VAPID 推播金鑰
const vapidKeys = webpush.generateVAPIDKeys();
const publicVapidKey = vapidKeys.publicKey;
const privateVapidKey = vapidKeys.privateKey;

console.log('🔑 已成功自動生成合格的 VAPID 推播金鑰！');
console.log('Public Key:', publicVapidKey);

webpush.setVapidDetails(
  'mailto:admin@rail-monitor.tw',
  publicVapidKey,
  privateVapidKey
);

let subscriptions = [];

// 1. 接收前端訂閱請求 API
app.post('/subscribe', (req, res) => {
  const subscription = req.body;
  subscriptions.push(subscription);
  res.status(201).json({ status: 'success', message: '已成功訂閱離線事故告警！' });
});

// 2. VAPID 公鑰提供給前端
app.get('/vapid-public-key', (req, res) => {
  res.json({ publicKey: publicVapidKey });
});

// 3. 健康檢查 Route (讓 Render 快速確認伺服器健康)
app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// 4. 首頁預設路由
app.get('/', (req, res) => {
  const indexPath = path.join(staticDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.send('<h1>全台軌道監控伺服器運作中！</h1>');
  }
});

// 5. 定時任務：每小時自動執行 (Cron 語法: 0 * * * *)
cron.schedule('0 * * * *', async () => {
  console.log('⏰ [Cron] 開始每小時全台軌道事故數據輪詢...');

  const newIncident = {
    system: "台灣鐵路",
    time: "08:44",
    eventTitle: "枋山＝枋野段遭土石流淹沒軌道 搶修中",
    sourceDetail: "東台灣新聞網 / FB 事故通報台"
  };

  if (newIncident) {
    const payload = JSON.stringify({
      title: `🚨 全台軌道事故即時通報 (${newIncident.system})`,
      body: `${newIncident.time} - ${newIncident.eventTitle}\n來源：${newIncident.sourceDetail}`,
      icon: 'https://cdn-icons-png.flaticon.com/512/3448/3448609.png',
      url: '/'
    });

    subscriptions.forEach(sub => {
      webpush.sendNotification(sub, payload).catch(err => {
        console.error('推播發送失敗或訂閱過期:', err);
      });
    });
  }
});
