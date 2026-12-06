package expo.modules.escposprinter

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbEndpoint
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.util.UUID
import kotlin.math.min

// Sends raw ESC/POS bytes to a receipt printer over Bluetooth Classic (SPP)
// or USB. The receipt itself is built in JS (src/lib/receipt.ts).
class EscPosPrinterModule : Module() {
  private val context: Context
    get() = appContext.reactContext
      ?: throw CodedException("ERR_NO_CONTEXT", "Android context is not available", null)

  override fun definition() = ModuleDefinition {
    Name("EscPosPrinter")

    AsyncFunction("listBluetoothPrinters") {
      bluetoothDevices()
    }

    AsyncFunction("printBluetooth") { address: String, data: List<Int> ->
      printBluetooth(address, toBytes(data))
    }

    AsyncFunction("listUsbPrinters") {
      usbDevices()
    }

    AsyncFunction("printUsb") { vendorId: Int, productId: Int, data: List<Int>, promise: Promise ->
      printUsb(vendorId, productId, toBytes(data), promise)
    }
  }

  private fun toBytes(data: List<Int>): ByteArray = ByteArray(data.size) { data[it].toByte() }

  // ---------------------------------------------------------------- Bluetooth

  private fun adapter(): BluetoothAdapter {
    val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    val adapter = manager?.adapter
      ?: throw CodedException("ERR_BT_UNAVAILABLE", "This device has no Bluetooth", null)
    if (!adapter.isEnabled) {
      throw CodedException("ERR_BT_OFF", "Bluetooth is turned off", null)
    }
    return adapter
  }

  @SuppressLint("MissingPermission")
  private fun bluetoothDevices(): List<Map<String, Any?>> {
    try {
      return adapter().bondedDevices.map {
        mapOf("name" to (it.name ?: it.address), "address" to it.address)
      }
    } catch (e: SecurityException) {
      throw CodedException("ERR_BT_PERMISSION", "Bluetooth permission was not granted", e)
    }
  }

  @SuppressLint("MissingPermission")
  private fun printBluetooth(address: String, bytes: ByteArray) {
    val device = adapter().getRemoteDevice(address)
    var socket: BluetoothSocket? = null
    try {
      socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
      socket.connect()
      val out = socket.outputStream
      var offset = 0
      while (offset < bytes.size) {
        val n = min(BT_CHUNK, bytes.size - offset)
        out.write(bytes, offset, n)
        out.flush()
        offset += n
      }
      // Give the printer time to take in the last bytes before the link closes.
      Thread.sleep(500)
    } catch (e: SecurityException) {
      throw CodedException("ERR_BT_PERMISSION", "Bluetooth permission was not granted", e)
    } catch (e: IOException) {
      throw CodedException(
        "ERR_BT_PRINT",
        "Could not reach the Bluetooth printer. Check it is on and paired.",
        e,
      )
    } finally {
      try {
        socket?.close()
      } catch (_: IOException) {
      }
    }
  }

  // ---------------------------------------------------------------------- USB

  private val usbManager: UsbManager
    get() = context.getSystemService(Context.USB_SERVICE) as UsbManager

  // Prefers a USB printer-class interface; falls back to any bulk OUT endpoint
  // because some printers report a vendor-specific class.
  private fun printerEndpoint(device: UsbDevice): Pair<UsbInterface, UsbEndpoint>? {
    var fallback: Pair<UsbInterface, UsbEndpoint>? = null
    for (i in 0 until device.interfaceCount) {
      val intf = device.getInterface(i)
      for (e in 0 until intf.endpointCount) {
        val ep = intf.getEndpoint(e)
        if (ep.type == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.direction == UsbConstants.USB_DIR_OUT) {
          if (intf.interfaceClass == UsbConstants.USB_CLASS_PRINTER) return intf to ep
          if (fallback == null) fallback = intf to ep
        }
      }
    }
    return fallback
  }

  private fun usbDevices(): List<Map<String, Any?>> =
    usbManager.deviceList.values
      .filter { printerEndpoint(it) != null }
      .map {
        val product = runCatching { it.productName }.getOrNull()
        val maker = runCatching { it.manufacturerName }.getOrNull()
        mapOf(
          "name" to listOfNotNull(maker, product).joinToString(" ").ifBlank { "USB printer" },
          "vendorId" to it.vendorId,
          "productId" to it.productId,
        )
      }

  private fun printUsb(vendorId: Int, productId: Int, bytes: ByteArray, promise: Promise) {
    val device = usbManager.deviceList.values.firstOrNull {
      it.vendorId == vendorId && it.productId == productId
    }
    if (device == null) {
      promise.reject(CodedException("ERR_USB_NOT_FOUND", "USB printer is not connected", null))
      return
    }
    if (usbManager.hasPermission(device)) {
      writeUsb(device, bytes, promise)
      return
    }

    // Ask the user for access, then print once they answer.
    val ctx = context
    val action = "${ctx.packageName}.ESCPOS_USB_PERMISSION"
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        if (intent.action != action) return
        try {
          c.unregisterReceiver(this)
        } catch (_: IllegalArgumentException) {
        }
        if (intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) {
          Thread {
            try {
              writeUsb(device, bytes, promise)
            } catch (e: Exception) {
              promise.reject(CodedException("ERR_USB_WRITE", e.message ?: "USB print failed", e))
            }
          }.start()
        } else {
          promise.reject(CodedException("ERR_USB_DENIED", "USB printer access was denied", null))
        }
      }
    }
    val filter = IntentFilter(action)
    if (Build.VERSION.SDK_INT >= 33) {
      ctx.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      ctx.registerReceiver(receiver, filter)
    }
    val intent = Intent(action).setPackage(ctx.packageName)
    val flags = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
    usbManager.requestPermission(device, PendingIntent.getBroadcast(ctx, 0, intent, flags))
  }

  private fun writeUsb(device: UsbDevice, bytes: ByteArray, promise: Promise) {
    val target = printerEndpoint(device)
    if (target == null) {
      promise.reject(CodedException("ERR_USB_ENDPOINT", "USB device is not a printer", null))
      return
    }
    val (intf, ep) = target
    val conn = usbManager.openDevice(device)
    if (conn == null) {
      promise.reject(CodedException("ERR_USB_OPEN", "Could not open the USB printer", null))
      return
    }
    try {
      if (!conn.claimInterface(intf, true)) {
        promise.reject(CodedException("ERR_USB_CLAIM", "USB printer is busy", null))
        return
      }
      var offset = 0
      while (offset < bytes.size) {
        val n = min(USB_CHUNK, bytes.size - offset)
        val chunk = bytes.copyOfRange(offset, offset + n)
        val sent = conn.bulkTransfer(ep, chunk, n, USB_TIMEOUT_MS)
        if (sent < 0) {
          promise.reject(CodedException("ERR_USB_WRITE", "Sending to the USB printer failed", null))
          return
        }
        offset += sent
      }
      conn.releaseInterface(intf)
      promise.resolve(null)
    } finally {
      conn.close()
    }
  }

  companion object {
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    private const val BT_CHUNK = 512
    private const val USB_CHUNK = 4096
    private const val USB_TIMEOUT_MS = 5000
  }
}
