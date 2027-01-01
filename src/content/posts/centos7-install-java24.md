---
title: centos7安装java24
published: 2025-04-22
updated: 2025-06-22
draft: false
description: "在 CentOS 7 上用 wget 从 Oracle 下载 JDK 24 的 RPM 包并安装的简短记录，附每一步的截图。"
image: /upload/image-VbxY.jpg
tags: ["服务器", "Linux", "教程"]
category: "运维与建站"
comment: true
---

在[Java 下载 |神谕 --- Java Downloads | Oracle](https://www.oracle.com/java/technologies/downloads/?er=221886)，我们可以看到jdk24 x64 RPM [Linux](https://www.oracle.com/java/technologies/downloads/?er=221886#jdk24-linux)的下载地址，先复制

![](/upload/image-VbxY.jpg)
## 用wget下载

```
wget https://download.oracle.com/java/24/latest/jdk-24_linux-x64_bin.rpm
```

然后下载完成后是这样的![](/upload/image-wIST.jpg)

先确定一下文件名称

```
[root@iZwz99mgbyghamcl7b1givZ ~]# ls
```
