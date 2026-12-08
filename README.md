# 江苏家教资源 H5

从微信公众号打开，按江苏地级市和区县查找本地家教群。

## 上传和换码

1. 在 [incoming 目录上传图片](https://github.com/sortriana95-cpu/qinghejiajiao-h5/upload/main/incoming)。用区县代码命名，例如如皋市的 `320682.png`，然后提交到 `main`。
2. 打开 [管理群二维码并发布](https://github.com/sortriana95-cpu/qinghejiajiao-h5/actions/workflows/publish-qr.yml)，点击 **Run workflow**。操作选 `publish`，填写区县代码及微信显示的到期时间（北京时间 `YYYY-MM-DD HH:mm`）。
3. 工作流成功后在微信打开 [如皋进群页](https://sortriana95-cpu.github.io/qinghejiajiao-h5/?city=nantong&area=320682)，长按图片识别。换码重复以上步骤，下架请选择 `unpublish`。

使用具备仓库写权限的 GitHub 账号即可。此仓库公开，只上传用于公开分享的群码。
