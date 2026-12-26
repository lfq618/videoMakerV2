### 先说结论

独立游戏团队做 3D 角色，通常卡在三步：建模、绑骨、做动画。用腾讯混元 3D 的一组 API，可以把这三步串成一条流水线：

1.  **HY-3D-3.6**：用角色概念图生成 3D 模型；
2.  **HY-3D-Rigging**：自动绑骨蒙皮，可直接套用 48 种预设动作；
3.  **HY-3D-Motion**：用一句话描述生成动作数据，输出带动画的 FBX；
4.  导出 FBX，导入 Godot、Unity 等引擎使用。

适合：原型验证、NPC、小怪、群演角色这类需要"快速能动起来"的角色。

主角级角色建议把 AI 结果当作初稿，再由美术精修拓扑、权重和动画。

### 效果示例

**案例：科幻修理工程师**：护甲叠层分明，布料褶皱自然，背包和腰带轮廓清晰。

![科幻修理工程师：上传的参考图片](https://dscache.tencent-cloud.cn/upload/nodir/66-4e352133f908d4909a30a5f39dcdca8acd692488.png)

科幻修理工程师：上传的参考图片

_输入图：上传的参考图片_

![科幻修理工程师：Hy3D 3.6 生成模型渲染](https://dscache.tencent-cloud.cn/upload/nodir/777-5d7f6f53211c0dbb241e20b57aef14942250018f.png)

科幻修理工程师：Hy3D 3.6 生成模型渲染

_3D 渲染图：Hy3D 3.6 生成模型渲染_

![科幻修理工程师：局部特写](https://dscache.tencent-cloud.cn/upload/nodir/88-f23c29d8171bc6f720216dc2c8971a5c0a85c3f7.png)

科幻修理工程师：局部特写

_局部特写：模型细节放大展示_

### 第 1 步：准备一张"好绑骨"的概念图

绑骨效果很大程度取决于模型本身。根据 HY-3D-Rigging 的输入要求，生成角色时就要提前注意：

-   **标准姿态**：人形角色采用 A Pose 或 T Pose，尽量保持无动作状态；
-   **不带额外组件**：模型中不要包含坐骑、翅膀等人体以外的部件；
-   **避免复杂外形**：尽量避免松散衣物、飘带配饰和复杂发型；
-   **非人形角色**：建议用二足、四足、鸟类等单一生命体，姿态简洁。注意，非人形角色不支持动作模板生成。

### 第 2 步：生成角色模型

调用 `hy-3d-3.6`，设置 `generate_type=Normal`（带纹理），通过 `result_format` 选择 `fbx`。绑骨接口支持 FBX 和 GLB 输入，所以也可以直接使用默认输出的 GLB。

代码语言：bash

AI代码解释

复制

```bash
curl -X POST 'https://tokenhub.tencentmaas.com/v1/api/3d/submit' \
  -H "Authorization: Bearer ${APIKEY}" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "hy-3d-3.6",
    "image_url": "https://example.com/character_tpose.png",
    "generate_type": "Normal",
    "enable_pbr": true,
    "result_format": "fbx"
  }'
```

### 第 3 步：自动绑骨，并套用预设动作

把上一步的模型文件地址交给 `hy-3d-rigging`。文件为 FBX 或 GLB 格式，不超过 60MB。`motion_type` 可选 1～48 种预设动作，常用的有：

| 类型  | 预设动作（motion\\_type） |
| --- | --- |
| 移动  | 走路（23/24/25）、慢跑（32/33）、奔跑（34）、冲刺跑（35/36/37） |
| 待机  | 待机（26/27） |
| 战斗  | 回旋踢（1）、左勾拳（2）、蓄力攻击（3）、连续击打（17）、受击（8/9/10）、受击倒地（11/12） |
| 跳跃  | 原地跳（38/46）、向前大跳（40/41）、跨越（42）、后空翻（21） |
| 其他  | 左转弯（30）、右转弯（31）、街舞（28）、打太极（20）等 |

代码语言：bash

AI代码解释

复制

```bash
curl -X POST 'https://tokenhub.tencentmaas.com/v1/api/3d/submit' \
  -H "Authorization: Bearer ${APIKEY}" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "hy-3d-rigging",
    "file_3d": {"url": "https://example.com/character.fbx"},
    "motion_type": 26
  }'
```

查询结果时，把 `model` 改为 `hy-3d-rigging`，传入任务 ID，即可拿到带骨骼信息的 3D 模型。

### 第 4 步（可选）：用一句话生成自定义动作

预设动作不够用时，可以调用 `hy-3d-motion`，用文字描述想要的动作：

| 参数  | 说明  |
| --- | --- |
| `prompt` | 动作描述，最多 128 个字符，例如 `A person walks forward` |
| `duration` | 动画时长 1～12 秒，默认 5 秒 |
| `enable_duration_est` | 开启后根据描述自动匹配合适的时长 |
| `enable_rewrite` | 开启后自动扩写、完善动作描述 |
| `enable_mesh` | 返回的 FBX 是否带蒙皮网格，默认 true |
| `retarget_file` | 需要重定向的模型，仅支持混元生3D 动画模板接口生成的模型 |

输出是带动画数据的 FBX 文件。

### 第 5 步：导入引擎

-   **Godot / Unity**：导入 FBX 后，检查骨骼层级和动画片段，再接入动画状态机；
-   **已有 Mixamo 工作流**：导出的 FBX 也可以按原有流程继续处理；
-   导入后重点检查三件事：缩放比例、朝向（前向轴）、动画是否带根骨位移。

### 成本参考

| 步骤  | 接口  | 积分/次 |
| --- | --- | --- |
| 生成角色 | HY-3D-3.6 | 25～75 |
| 绑骨蒙皮 + 预设动作 | HY-3D-Rigging | 10  |
| 文生动作 | HY-3D-Motion | 10  |

一个角色从生成到绑好骨、带一套动作，约 35～95 积分（约 4～11 元，1 积分 = 0.12 元）；每多生成一个自定义动作再加 10 积分。失败的任务不计费。注意，绑骨和文生动作接口默认各 1 个并发，批量处理时要排队提交。

### 开始使用

1.  登录腾讯云，开通**大模型服务平台** **TokenHub**；
2.  进入 TokenHub 的 API Key 管理页面创建 API Key（子账号调用需由主账号授予 `QcloudTokenhubFullAccess` 策略）；
3.  调用 `hy-3d-3.6` 模型，按量**后付费**：HY-3D-3.6 每次消耗 25～75 积分，1 积分 = 0.12 元，按日结算；未成功返回可用结果的任务不计费（[查看计费说明](https://cloud.tencent.com/document/product/1823/130055?from_column=20421&from=20421#f3467bce-0fb1-471f-a528-1a4e5885db33)）。

Hy3D 3.6 全新上线，**限时 8 折**（优惠以控制台实际结算为准）。👉 免[费体验 HY-3D-3.6](https://console.cloud.tencent.com/tokenhub/creation?modelId=HY-3D-3.6%C2%AEionId%3D1&tab=3d&from_column=20421&from=20421)