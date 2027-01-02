package app.skiresort3d.ui.resorts

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.repository.PackDownloadFailure
import app.skiresort3d.data.repository.PackDownloadStatus
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineMuted
import java.util.Locale
import kotlin.math.roundToInt

@Composable
fun PackDownloadDialog(
    resort: ResortItem,
    localeCode: String,
    downloadStatus: PackDownloadStatus,
    sizeBytes: Long?,
    isUpdate: Boolean = false,
    onStartDownload: () -> Unit,
    onDismiss: () -> Unit,
) {
    val name = resort.displayName(localeCode)
    val sizeLabel = sizeBytes?.let { formatBytesMb(it) } ?: "7–10 MB"
    val isBusy = downloadStatus is PackDownloadStatus.Downloading || downloadStatus is PackDownloadStatus.Extracting

    val (title, body, buttonText) = if (isUpdate) {
        when (localeCode) {
            "ja" -> Triple(
                "オフラインマップを更新",
                "「$name」の新しい3Dマップデータ（約 $sizeLabel）が利用可能です。今すぐ更新しますか？",
                "更新 ($sizeLabel)",
            )
            "en" -> Triple(
                "Update Offline 3D Map",
                "A newer 3D map pack for $name (~$sizeLabel) is available. Update now?",
                "Update ($sizeLabel)",
            )
            "fr" -> Triple(
                "Mettre à jour la carte 3D",
                "Une carte 3D plus récente de $name (environ $sizeLabel) est disponible. La télécharger maintenant ?",
                "Mettre à jour ($sizeLabel)",
            )
            else -> Triple(
                "更新離線 3D 雪場圖資",
                "偵測到「$name」有新版離線 3D 圖資（約 $sizeLabel），是否立即更新？",
                "立即更新 ($sizeLabel)",
            )
        }
    } else {
        when (localeCode) {
            "ja" -> Triple(
                "オフラインマップをダウンロード",
                "「$name」の3Dマップデータ（約 $sizeLabel）はまだ端末に保存されていません。ダウンロードして3Dマップを開きますか？",
                "ダウンロード ($sizeLabel)",
            )
            "en" -> Triple(
                "Download Offline 3D Map",
                "The 3D map pack for $name (~$sizeLabel) is not downloaded yet. Download it now to open the 3D resort map?",
                "Download ($sizeLabel)",
            )
            "fr" -> Triple(
                "Télécharger la carte 3D",
                "La carte 3D de $name (environ $sizeLabel) n’est pas encore sur ce téléphone. La télécharger et l’ouvrir ?",
                "Télécharger ($sizeLabel)",
            )
            else -> Triple(
                "下載離線 3D 雪場圖資",
                "「$name」的離線 3D 圖資（約 $sizeLabel）尚未下載至手機，是否立即下載並開啟 3D 地圖？",
                "立即下載 ($sizeLabel)",
            )
        }
    }

    AlertDialog(
        onDismissRequest = { if (!isBusy) onDismiss() },
        title = {
            Text(text = title, fontWeight = FontWeight.Bold, fontSize = 17.sp)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(text = body, fontSize = 14.sp)

                when (downloadStatus) {
                    is PackDownloadStatus.Downloading -> {
                        LinearProgressIndicator(
                            progress = { downloadStatus.progress },
                            modifier = Modifier.fillMaxWidth(),
                            color = AlpineBlue,
                        )
                        val pct = (downloadStatus.progress * 100).roundToInt()
                        val dlMb = formatBytesMb(downloadStatus.downloadedBytes)
                        val totMb = formatBytesMb(downloadStatus.totalBytes)
                        Text(
                            text = "$pct%  ($dlMb / $totMb)",
                            fontSize = 12.sp,
                            color = AlpineMuted,
                        )
                    }

                    PackDownloadStatus.Extracting -> {
                        LinearProgressIndicator(
                            modifier = Modifier.fillMaxWidth(),
                            color = AlpineBlue,
                        )
                        Text(
                            text = when (localeCode) {
                                "ja" -> "マップデータを展開中..."
                                "en" -> "Extracting map pack..."
                                "fr" -> "Décompression…"
                                else -> "正在解壓縮圖資..."
                            },
                            fontSize = 12.sp,
                            color = AlpineMuted,
                        )
                    }

                    is PackDownloadStatus.Error -> {
                        Text(
                            text = packFailureText(downloadStatus.reason, localeCode),
                            fontSize = 12.sp,
                            color = Color(0xFFDC2626),
                        )
                    }

                    PackDownloadStatus.Idle -> Unit
                }
            }
        },
        confirmButton = {
            Button(
                onClick = onStartDownload,
                enabled = !isBusy,
                colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            ) {
                Text(
                    text = if (downloadStatus is PackDownloadStatus.Error) {
                        when (localeCode) {
                            "ja" -> "再試行"
                            "en" -> "Retry"
                            "fr" -> "Réessayer"
                            else -> "重試下載"
                        }
                    } else {
                        buttonText
                    },
                    fontWeight = FontWeight.Bold,
                )
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                enabled = !isBusy,
            ) {
                Text(
                    text = when (localeCode) {
                        "ja" -> "キャンセル"
                        "en" -> "Cancel"
                        "fr" -> "Annuler"
                        else -> "取消"
                    },
                )
            }
        },
    )
}

internal fun packFailureText(reason: PackDownloadFailure, localeCode: String): String = when (reason) {
    PackDownloadFailure.NO_CONNECTION -> when (localeCode) {
        "ja" -> "接続できませんでした。電波の良い場所でもう一度お試しください。"
        "en" -> "No connection. Try again where the signal is better."
        "fr" -> "Pas de connexion. Réessayez là où le réseau est meilleur."
        else -> "連不上網路。請到收訊較好的地方再試一次。"
    }
    PackDownloadFailure.NOT_AVAILABLE -> when (localeCode) {
        "ja" -> "このスキー場のマップは現在ダウンロードできません。しばらくしてからお試しください。"
        "en" -> "The map for this resort can't be downloaded right now. Try again later."
        "fr" -> "La carte de cette station n’est pas disponible pour l’instant. Réessayez plus tard."
        else -> "這個雪場的地圖目前無法下載，請稍後再試。"
    }
    PackDownloadFailure.DAMAGED -> when (localeCode) {
        "ja" -> "ダウンロードしたマップが正しくなかったため、保存しませんでした。もう一度お試しください。"
        "en" -> "The downloaded map wasn't complete, so it wasn't saved. Try again."
        "fr" -> "La carte téléchargée était incomplète et n’a pas été gardée. Réessayez."
        else -> "下載的地圖不完整，所以沒有儲存。請再試一次。"
    }
    PackDownloadFailure.NO_SPACE -> when (localeCode) {
        "ja" -> "端末の空き容量が足りません。空きを作ってからお試しください。"
        "en" -> "Your phone is out of space. Free some up, then try again."
        "fr" -> "Le téléphone n’a plus de place. Libérez-en un peu et réessayez."
        else -> "手機空間不足。請先清出空間，再試一次。"
    }
    PackDownloadFailure.OTHER -> when (localeCode) {
        "ja" -> "マップをダウンロードできませんでした。もう一度お試しください。"
        "en" -> "The map couldn't be downloaded. Try again."
        "fr" -> "La carte n’a pas pu être téléchargée. Réessayez."
        else -> "地圖下載失敗，請再試一次。"
    }
}

private fun formatBytesMb(bytes: Long): String {
    val mb = bytes / (1024.0 * 1024.0)
    return String.format(Locale.US, "%.1f MB", mb)
}
