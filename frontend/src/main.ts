import './style.css';

// 空壳 boot：只校验挂载点存在性并占位——三层装配（数据 twinClient / 视觉 scene+fx /
// 交互 panel+轮询）随后续任务批次填充，本文件届时收口为总装线。
const appOrNull = document.querySelector<HTMLDivElement>('#app');
if (appOrNull === null) {
  throw new Error('初始化失败：index.html 缺少 #app 挂载点');
}
appOrNull.textContent = '数字孪生面板装配中…';
