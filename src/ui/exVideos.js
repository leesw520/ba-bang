/**
 * 캐릭터별 EX 스킬 영상 주소 (나무위키 캐릭터 문서의 EX 스킬 표 → 애니메이션 영상).
 * 파일을 받지 않고 주소로 바로 재생한다. 문서가 바뀌거나 외부 재생이 막히면 컷씬은 캐릭터 일러스트로 대신한다.
 * 같은 이름의 로컬 파일(src/assets/ex-video/<id>.mp4)이 있으면 그쪽을 먼저 쓴다.
 * 모은 날: 2026-12-11
 */
export const EX_VIDEO_LINKS = {
  serika: 'https://i.namu.wiki/i/1LjJu5ctbQpleIEjnH5omNoBrClUmEfKW4qmQPYVRCHmJfAj4i0guWSvggYhowF4ea2gV3bPPpz5e7-EAjzN_w.mp4',
  shiroko: 'https://i.namu.wiki/i/_r1frMC1TvMSRTIoDCYZxG63aRuJBCUbaG-u3FDKxGFmwHNF_ZGp3uUS9vBI2uDqCM0xFP_9n3dYEq6Mfm3UKw.mp4',
  nonomi: 'https://i.namu.wiki/i/Oa9o9QF_TLAoOfTS0ezoQ4Oy5okunAz5MlySZ1qjOqzLvIySXAbQJU8c64RJI9tAyU6EUpRwyfQxJCoQUpFS2w.mp4',
  hoshino: 'https://i.namu.wiki/i/dZ0uvxnsJcbLCvoX4lu3He05ql1cVe4DqH466gCtEqDRMD2_8_4b-fzd40XTV0FDPz5NomPaXzaBwe2CNF6KKw.mp4',
  aru: 'https://i.namu.wiki/i/sDo99O8iJz0aOXNrm-Lv8T-JtutFLPBeCY55KuA9rVaj5PliSkys3wIp6sXEGoAbpVsTpHd0Fl1vltEqpNux_w.mp4',
  kayoko: 'https://i.namu.wiki/i/4jdOTkWO0_mTjm3h7-C6HidfE_-PE-FG0Bc1GvdxpDnCUCvW4kiWaLzwsTf6cKagM_anTlTCBGgr5DPJmZfK-g.mp4',
  hina: 'https://i.namu.wiki/i/ozP9cMs8dwCSTdhW1Swtq_-J6EngD7l2rRLts348Rxh4OX-CcYDGI5XaB5NduKgI2GbMl-_hv9ht45lwaS7-1Q.mp4',
  iori: 'https://i.namu.wiki/i/AOg_mhO1vuJ9YBoVLiU6cs3tnhRu89mrojwirsKfBgPFugQB0n59O-mFISl2u7jxAZICZXpXwDrJOerznh8iuw.mp4',
  haruna: 'https://i.namu.wiki/i/YTYFSon87vVBqf_iw8VmtkN3-lLD2iBzkC_G-2y2odc5DiIjwDGnOvb5asZ2f55YLNz3ZByR6pZl-XxV4Rb1ZQ.mp4',
  yuuka: 'https://i.namu.wiki/i/SGUjCEF3vs0qTGW-k-kXFLehe1hEM224VF25COsiAbT42gpTH-sokMA06ubgNRfDR1t382CspMspWy7bBB5_Vw.mp4',
  neru: 'https://i.namu.wiki/i/I5Rq1msf5jYi-yYTeyg8V0c_AlqAqXvQkfWIEggM6w6prkgnxhpoox6gM8sip7ooVkDsJUOfpb5chficJaO5_w.mp4',
  asuna: 'https://i.namu.wiki/i/iMmjeEoRaX3pv_H7kmM9DTajBT594BhTrlY_6tsNRsAOcvwGldo8HSddHRu-RwiloVWn3NynIRbGO3fKuYFmpQ.mp4',
  maki: 'https://i.namu.wiki/i/3Jt6eUqTK5hFA1-ynHmeJVurxcqrznyNAcjvEpy92tEYi6U84NnXzYxdNON0PPf99Mp0eAJOeUb2yS_3FOtauA.mp4',
  arisu: 'https://i.namu.wiki/i/gKso9-7tLz8ImFlA8Q2m8GSGlbGTl2j_wYmIPEdFBZHMn7lXIJc_8p203VnctCj7FdlR9V9HAH3icYpW7HDLhQ.mp4',
  mika: 'https://i.namu.wiki/i/03O4Pm-llZrG5YCZ-M4Brg9DXunZmhnwzxPbHVPbntZ26LRRo1FROa6-qGnAYcExSYC7vUvg9UHIOmKJa6CX5g.mp4',
  hifumi: 'https://i.namu.wiki/i/-pkLRPhEb_N1hhJodom25JAemvQwlIatClHxgRAQ617BUfUU7urZneYCo44XrDUv21P94yrUr-PEAp3YoQQyaQ.mp4',
  azusa: 'https://i.namu.wiki/i/KZSAEOrbt0cwV3jkDXSVwxxtq6A_mJfk_kvn2gCYsoMgC_8Io8jTEsQGVDfbJgnnaLHAZuuUg7FeeJr7GV29Pw.mp4',
  kazusa: 'https://i.namu.wiki/i/TcSs7cckrQBE9aVD7GHIsjihJgcJEcSrCNOrdbjAp8k5cAtFfFAHUCw3igw631rtkKm5q1evOWqdlVsaOBTbFA.mp4',
  natsu: 'https://i.namu.wiki/i/HLQfJJ3_kJ97kFBshbF3BeKd13Pp9dGIJIOd-SusoY-oSAJPDDhhFpLGO0idssCYyL7k_OtwdmZLAc9AJ1ZTAg.mp4',
  wakamo: 'https://i.namu.wiki/i/l-lmmCrjFV1Xf4pJsoZLN0rcoFdokTDFFw1KSwuJ4n87JilacNFVC0-m9Tnkmf_QFQ4Y3kgwfgJixvLr8nY5rQ.mp4',
  mutsuki: 'https://i.namu.wiki/i/EryhWc6dar3TvMPz_qb3Je-1b7L04hbrKblBh4RBAH0EcedOh8iv1ZkJpGzC9A-O681miq6C3elO5FfLsIOq3g.mp4',
  haruka: 'https://i.namu.wiki/i/QvsaIC3ypIXpAEsA4byHItokMDywW12fWRRL8j1rywi_WmuK0-v107tXR4Todq5bmVAxU2MPej0r_MlFFjUrdQ.mp4',
  junko: 'https://i.namu.wiki/i/faO_mbCGfMVUVBz1XQ0tYfH0QCpXOYcUePTL34tMreqLv2AtrpSTODTdjIAWZV4pBrcurr6-YNY9rkK8k1b0qA.mp4',
  akane: 'https://i.namu.wiki/i/LT-oGr-stVU-WuHy5_UYFzvPLCX2XiKsXqkg1TImk3NOHbn0ayd44-xg1mIhT-yY3YlaiKGewKLOkN45Qqmlfg.mp4',
  midori: 'https://i.namu.wiki/i/ruDhl1IZmolXqg35Z2S-6Ll5nrd4wtVn-YGAPtU_tICnMf5CDoIvy7dWBM3yT7-9Tk_uAS7Cr_Swl05DAtxMOg.mp4',
  momoi: 'https://i.namu.wiki/i/UScCuF9_xeJoLCQDBja0pl5-aezT0o3pKU0UKr4W9TAbLOFhUbTYhJFwu_W2MYfnlq8czUG26MWc-9C2sShkTw.mp4',
  noa: 'https://i.namu.wiki/i/pK-SfEsBU-lPk7V17wkwCXyjCUGYgrR_1FziWuh3cznv6b5dDRStqW_9YPqoBTkNHVVGyM9BzV2wEa-MsidLZQ.mp4',
  koyuki: 'https://i.namu.wiki/i/yTn2gJjl7aujretZzX9x9KGgcu4WTJP1sD0JzvmhyjdkKj0ijM8v_U9RiqO2zdslt0Xr3kF4hSkxT48FbE0G1g.mp4',
  hasumi: 'https://i.namu.wiki/i/R4_T06NGgLl0tSkJ97QyQYu4EQDJcYLZ-8zKb2ILMk3I7jSfBVMa3g5Ztaz9gBydScales_5CK2ZhsOsnrb0yg.mp4',
  suzumi: 'https://i.namu.wiki/i/pkLaF4bMIPuFDLLMlueavvAOZMLGRvtX4MOCwwkQM5imXEpO5TD6MeHRisDteBujmEHrLuAC8pX-b9ncDmaa2A.mp4',
  ui: 'https://i.namu.wiki/i/tbZ8AcIZt0bH4v-yOWcNZwIh9YOhlfH6p4f8BB6jRtxqJ4kAp20yVSw1N9g2rduk50j2vScY00ipTSqdUnxIuw.mp4',
  izuna: 'https://i.namu.wiki/i/CtWFQgGEz_U61fT7wBmUFBog_iOdbw86frkX_RTyZ57TTTc5yCD0IJCyWXLprm4RFabtbo4bo6XTkpW6Iptw5w.mp4',
  shun: 'https://i.namu.wiki/i/8Wjg3h_Mq-L1itOCiPSbRt_F5EWrzBHlwEQHqA9__CgulxN8ASCV__jcG6KXfiGDIRQIATF6SyMw8Fg7hnrRrw.mp4',
  cherino: 'https://i.namu.wiki/i/C3S6SSsH7NDX8obAtoliRZhTeop48fN1qVl-aWB1k3RN7TbaMBzOJbvM1ZMUuB3Fh18_erBIC3cZZnnl0MelfQ.mp4',
  miyu: 'https://i.namu.wiki/i/L-M0B7h298NFsBjJuf76-ORvcCNOxpHN7OT91X6_CvVQXm1EmtVlYgAD4In-cFGkL6nCV06UR68ZmmvbQWpYuA.mp4',
}
