/** 首页「视觉参考」示例：本地预览素材，仅用于展示构图与氛围方向，不代表真实作品。 */
export interface VisualReference {
  id: number
  title: string
  genre: string
  image: string
  /** 自然宽高比，用于让媒体流保持真实比例 */
  ratio: number
  prompt: string
}

export const VISUAL_REFERENCES: VisualReference[] = [
  {
    id: 1,
    title: '午夜电车',
    genre: '悬疑',
    image: '/inspiration/reference-2.jpg',
    ratio: 3 / 2,
    prompt: '雨后的午夜商业街，霓虹灯把湿地面染成紫红色，一个人站在空荡的电车站台',
  },
  {
    id: 2,
    title: '沙漠公路',
    genre: '公路',
    image: '/inspiration/reference-5.jpg',
    ratio: 4 / 5,
    prompt: '烈日下的沙漠公路，红色岩壁夹道，一辆车驶向远处的山口',
  },
  {
    id: 3,
    title: '天台日落',
    genre: '甜宠',
    image: '/inspiration/reference-4.jpg',
    ratio: 4 / 5,
    prompt: '傍晚的城市天台，穿黄色运动装的女孩逆光站着，风吹动她的衣角',
  },
  {
    id: 4,
    title: '夜桥',
    genre: '都市',
    image: '/inspiration/reference-8.jpg',
    ratio: 3 / 2,
    prompt: '入夜后的城市大桥，车灯在江面拉出长曝光光轨，远处写字楼陆续亮灯',
  },
  {
    id: 5,
    title: '红墙蓝空',
    genre: '逆袭',
    image: '/inspiration/reference-7.jpg',
    ratio: 4 / 5,
    prompt: '正午强光下，穿红衣的女孩抬头看向深蓝色天空，脸上戴着彩色墨镜',
  },
  {
    id: 6,
    title: '镜面雪山',
    genre: '古装',
    image: '/inspiration/reference-1.jpg',
    ratio: 3 / 2,
    prompt: '清晨的雪山倒映在湖面，天空被日出染成橙粉色，岸边松林沉默',
  },
  {
    id: 7,
    title: '剧院招牌',
    genre: '豪门',
    image: '/inspiration/reference-9.jpg',
    ratio: 3 / 2,
    prompt: '老剧院门口巨大的发光招牌下，人流和车流都被拉成模糊的残影',
  },
  {
    id: 8,
    title: '弧线建筑',
    genre: '都市',
    image: '/inspiration/reference-6.jpg',
    ratio: 4 / 5,
    prompt: '从地面仰拍流线型高楼，蓝色玻璃幕墙把天空切成弧形的一线',
  },
  {
    id: 9,
    title: '橱窗之后',
    genre: '霸总',
    image: '/inspiration/reference-3.jpg',
    ratio: 3 / 2,
    prompt: '阳光落在白墙上的锐利阴影里，拎着购物袋的女人戴着墨镜走过橱窗',
  },
]
