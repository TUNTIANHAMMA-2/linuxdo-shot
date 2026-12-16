(async function initPopup() {
  const api = window.LShotAPI;
  const statusText = document.getElementById('pop-status-text');
  const btnSelect = document.getElementById('btn-select-mode');
  const btnOp = document.getElementById('btn-shot-op');

  let activeTab = null;
  try {
    const tabs = await api.callApi(api.raw.tabs, 'query', { active: true, currentWindow: true });
    activeTab = tabs?.[0] || null;
  } catch {
    activeTab = null;
  }

  if (!activeTab || !activeTab.url || !activeTab.url.startsWith('https://linux.do/')) {
    statusText.textContent = '请先打开 LINUX DO (linux.do) 的帖子页面。';
    return;
  }

  try {
    const resp = await api.callApi(api.raw.tabs, 'sendMessage', activeTab.id, {
      type: 'LSHOT_PING_PAGE',
    });
    if (resp && resp.ok && resp.onTopic) {
      statusText.textContent = resp.selecting
        ? `当前处于勾选导出模式（已选 ${resp.selectedCount} 楼）`
        : (resp.title || '已就绪，点击下方按钮在页面勾选楼层导出');
      btnSelect.disabled = false;
      btnOp.disabled = false;
    } else {
      statusText.textContent = '请进入具体帖子页面（/t/...）后导出截图。';
    }
  } catch {
    statusText.textContent = '请刷新当前 LINUX DO 页面后重试。';
  }

  async function trigger(mode) {
    if (!activeTab) return;
    try {
      await api.callApi(api.raw.tabs, 'sendMessage', activeTab.id, {
        type: 'LSHOT_ENTER_SELECT',
        mode,
      });
      window.close();
    } catch {
      statusText.textContent = '无法连接页面，请刷新后重试。';
    }
  }

  btnSelect.addEventListener('click', () => trigger('select'));
  btnOp.addEventListener('click', () => trigger('op'));
})();
