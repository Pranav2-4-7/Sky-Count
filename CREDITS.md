# Credits and asset provenance

| Bundled file | Source and credit | License | Changes |
| --- | --- | --- | --- |
| `static/sample.jpg`, also embedded in the preview | [Ouluhalli Car Park 20250216](https://commons.wikimedia.org/wiki/File:Ouluhalli_Car_Park_20250216.jpg) by Estormiz | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Cropped to source pixel rectangle (480, 740, 1730, 1510), converted to RGB, re-encoded without source metadata. |
| `evaluation/sparse.jpg` | [Wolapark dron](https://commons.wikimedia.org/wiki/File:Wolapark_dron.jpg) by Situus55 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Cropped to (1570, 510, 1830, 1080), converted to RGB, re-encoded without source metadata. |
| `evaluation/crowded.jpg` | [Tel Aviv parking lot](https://commons.wikimedia.org/wiki/File:Tel_Aviv_parking_lot.jpg) by Dolev | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Cropped to (23, 245, 660, 721), converted to RGB, re-encoded without source metadata. |

Image derivatives retain the source licenses. Rectangle coordinates use the source image's top-left origin and an exclusive right and bottom edge. A separate [Bell Works aerial photo by Szeremeta](https://commons.wikimedia.org/wiki/File:Bell_Works_Complex_Top-Down_Aerial_(110125).jpg), licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), was used for the early inference check.

**Detector.** YOLOX-S by Zheng Ge and colleagues at Megvii, pretrained on COCO. The model fetch script retrieves the official `0.1.1rc0` ONNX export. The [YOLOX project](https://github.com/Megvii-BaseDetection/YOLOX) uses Apache-2.0. See the [official ONNX export and preprocessing documentation](https://github.com/Megvii-BaseDetection/YOLOX/tree/main/demo/ONNXRuntime).

## India review images

| Derivative | Source and credit | License | Changes |
|---|---|---|---|
| evaluation/india/bengaluru-ring.jpg, static/india-sample.jpg, offline India sample | [Trafic In Bangalore](https://commons.wikimedia.org/wiki/File:Trafic_In_Bangalore.jpg) by Diptiprakashpalai | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Source crop (880, 420, 1470, 670), re-encoded without metadata. |
| evaluation/india/bengaluru-market.jpg | [Aerial view of KR Market and the Mysore Road Flyover](https://commons.wikimedia.org/wiki/File:Aerial_view_of_KR_Market_and_the_Mysore_Road_Flyover.jpg) by Vinu Thomas | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | Source crop (0, 1100, 680, 1410), re-encoded without metadata. |
| evaluation/india/mumbai.jpg | [Mumbai Eastern Freeway Northern end](https://commons.wikimedia.org/wiki/File:Mumbai_Eastern_Freeway_Northern_end.jpg) by Trinidade | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Source crop (0, 2480, 1300, 2990), re-encoded without metadata. |
| evaluation/india/hyderabad-night.jpg | [PJR Flyover at Night Illuminated Skyline](https://commons.wikimedia.org/wiki/File:PJR_Flyover_at_Night_Illuminated_Skyline.jpg) by Mohammad Anees Qamar | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Source crop (770, 450, 1280, 674), re-encoded without metadata. |

Each derivative retains the listed license. Redistribution must preserve credit, the license link and the changes listed here. Share-alike images retain their stated share-alike terms. The private nighttime attachment and the source originals are outside the ZIP.

## IISc comparison assets

The exploratory benchmark used AIM at IISc’s UVH-26 majority-vote validation annotations and two validation frames from Bengaluru under CC BY 4.0. The IISc model card lists Apache 2.0 for its repository and weights, and identifies the underlying Ultralytics implementation as AGPL v3 or newer. The release uses neither the IISc checkpoint nor the Ultralytics runtime. Only aggregate test results and the evaluation recipe are included. Credit Sharma et al., *Towards Image Annotations and Accurate Vision Models for Indian Traffic, Preliminary Dataset Release*, IISc, 2025.

[Dataset source](https://huggingface.co/datasets/iisc-aim/UVH-26) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [Publisher’s model terms](https://huggingface.co/iisc-aim/UVH-26) · [Technical report](https://arxiv.org/abs/2511.02563)
