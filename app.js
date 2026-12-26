const date = require('./utils/date');
const storage = require('./utils/storage');

App({
  onLaunch() {
    try {
      storage.loadForToday(date.todayString());
    } catch (error) {
      console.error('初始化本地数据失败', error);
    }
  }
});
