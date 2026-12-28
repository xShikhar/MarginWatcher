# Local inference assets

The application runs the [Xenova ONNX conversion](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) of [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2). See the included Apache 2.0 license. The quantized file was renamed from model_quantized.onnx to minilm.onnx. Weights are unchanged. The tokenizer and weights are verified at startup.

The model retrieves relevant English passages and ranks supported questions. Accounting calculations use explicit formulas. It does not predict prices or generate quotations.
