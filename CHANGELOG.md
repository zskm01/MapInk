# MapInk · 更新记录 / Changelog

## [v0.1.1](https://github.com/zskm01/MapInk/releases/tag/v0.1.1) · 2026-12-21

**Windows x64 (Win64) · 源码版 / Source release**

- 支持整本 JSON 导出、导入预览和追加独立副本。保留当前选择和稿内通勤关联。
- 读写时检查草稿与标注 ID、路线数据和端点引用。遇到损坏的数据暂停写入，可下载能读取到的原始文本。
- 保存前比对原值，浏览器支持 Web Locks 时串行写入。发生冲突或空间不足时提示导出当前内容。
- 升级沿用公开版 v1 存储键。兼容手动选择的早期本地版 v1 备份，不自动读取其他存储键。

Export all drafts as JSON, preview a file, and append independent copies without switching drafts. Validation checks IDs, route details, and commute endpoints. A failed read pauses writes and offers raw text when available. Save conflicts and storage errors now offer an export option. Web Locks serialize writes where supported. The public v1 storage key is unchanged, and earlier local v1 backup files can be imported explicitly.

[对比改动 / Compare](https://github.com/zskm01/MapInk/compare/v0.1.0...v0.1.1)

## [v0.1.0](https://github.com/zskm01/MapInk/releases/tag/v0.1.0) · 2026-12-21

首个公开版本，支持地图标注、自由绘制、路线比较、多方式通勤和本地草稿。

First public release with map annotations, freehand drawing, route comparison, linked commutes, and local drafts.
