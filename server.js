// server.js
const express = require('express');
const webpush = require('web-push');
const cron = require('node-cron');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// 自動生成符合規範的 VAPID 金鑰 (避免手動貼上格式/引號出錯)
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

// 儲存所有使用者的離線推播訂閱憑證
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
app.listen(PORT, () => console.log(`🚀 軌道輿情推播伺服器已啟動於 http://localhost:${PORT}`));