---
title: "PS 去除豆包 AI 水印教程"
published: 2026-06-07
updated: 2026-06-07
draft: false
description: "教你使用 Photoshop 2026 去除豆包 AI 图片水印的两种实用方法：区域覆盖法和识别填充法"
image: /upload/image1.png
tags: ["教程"]
category: "折腾与开发"
comment: true
unlisted: true
---

# 什么？！你还不会去除豆包 AI 水印？

---

## 一、环境准备

**软件：PS 2026（二合一版）**

下载方式：鼠标悬停在链接上，点击弹出的下载链接。

![PS2026 下载](/upload/image1.png)

---

## 二、获取原始图片

**右键另存为**，将图片保存到本地：

![右键另存为](/upload/image2.png)

![保存图片](/upload/image3.png)

> 💡 豆包 AI 图片通常有**两个水印**：一个在左上角，一个在右下角。

**打开 Adobe Photoshop 2026**

![打开 PS](/upload/image4.png)

![导入图片](/upload/image5.png)

---

## 三、去除水印

### 方法一：区域覆盖法

导入两张图，使用**矩形选区工具**框选右下角水印区域，`Ctrl + C` 复制，切换到带水印的图按住 `Shift` + `Ctrl + V` 粘贴覆盖。

![选区工具](/upload/image6.png) ![复制区域](/upload/image7.png)

![粘贴覆盖](/upload/image8.png) ![对齐效果](/upload/image9.png)

✅ **搞定**

---

### 方法二：识别填充法

选中水印区域，执行 **选择 → 颜色范围**，点击水印白色部分，调整直到选区清晰显示水印文字：

![颜色范围](/upload/image10.png)

![调整选区](/upload/image11.png)

点击**确定**

然后执行 **选择 → 修改 → 扩展**，输入 `10`，确定：

![修改扩展](/upload/image12.png)

右键选区，点击**填充（内容识别）**：

![右键填充](/upload/image13.png) ![填充选项](/upload/image14.png)

![最终效果](/upload/image15.png)

✅ **完成**
