function toast(title, icon) {
  wx.showToast({
    title: String(title).slice(0, 40),
    icon: icon || 'none',
    duration: 1800
  });
}

function alert(title, content) {
  wx.showModal({
    title: title || '提示',
    content: [content || '请稍后再试'].join('\n').slice(0, 600),
    showCancel: false,
    confirmText: '知道了',
    confirmColor: '#2f6f5e'
  });
}

function alertError(error) {
  const message = error && error.message ? error.message : String(error || '操作失败');
  alert('操作未完成', message);
}

function confirm(title, content, confirmText) {
  return new Promise((resolve) => {
    wx.showModal({
      title: title || '确认',
      content: content || '',
      confirmText: confirmText || '确定',
      cancelText: '取消',
      confirmColor: '#b54f3f',
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false)
    });
  });
}

module.exports = {
  toast,
  alert,
  alertError,
  confirm
};
