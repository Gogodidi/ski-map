package app.skiresort3d.data.team

import android.content.Context
import android.graphics.Bitmap
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

object TeamQrHelper {
    /**
     * Pure-JVM testable QR matrix encoder (`true` = dark module).
     */
    fun encodeQrMatrix(content: String, sizePx: Int = 512): BooleanArray {
        val hints = mapOf(
            EncodeHintType.MARGIN to 2,
            EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
        )
        val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx, hints)
        val out = BooleanArray(sizePx * sizePx)
        for (y in 0 until sizePx) {
            val rowOffset = y * sizePx
            for (x in 0 until sizePx) {
                out[rowOffset + x] = matrix.get(x, y)
            }
        }
        return out
    }

    fun generateQrBitmap(content: String, sizePx: Int = 512): Bitmap {
        val modules = encodeQrMatrix(content, sizePx)
        val darkColor = 0xFF18334B.toInt() // Alpine ink
        val lightColor = 0xFFFFFFFF.toInt()
        val pixels = IntArray(modules.size) { i -> if (modules[i]) darkColor else lightColor }
        return Bitmap.createBitmap(pixels, sizePx, sizePx, Bitmap.Config.ARGB_8888)
    }

    /**
     * Launches Google Play Services Code Scanner (no CAMERA permission required in app manifest).
     */
    fun scanInviteQrCode(
        context: Context,
        onCodeScanned: (String) -> Unit,
        onError: (String) -> Unit,
    ) {
        val options = GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .enableAutoZoom()
            .build()
        GmsBarcodeScanning.getClient(context, options)
            .startScan()
            .addOnSuccessListener { barcode ->
                val raw = barcode.rawValue.orEmpty()
                val code = TeamRules.normalizeInviteCode(raw)
                if (code.length == 6) {
                    onCodeScanned(code)
                } else {
                    onError("Invalid team invite QR code")
                }
            }
            .addOnFailureListener { e ->
                onError(e.message ?: "QR scanner unavailable")
            }
    }
}
