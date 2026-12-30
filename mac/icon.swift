// Draws the Dock icon: the HQ logo on a rounded black tile.
import AppKit
let args = CommandLine.arguments
let logo = NSImage(contentsOfFile: args[1])!
let px = 1024
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
let tile = NSRect(x: 100, y: 100, width: 824, height: 824)
NSBezierPath(roundedRect: tile, xRadius: 186, yRadius: 186).addClip()
NSColor.black.setFill(); tile.fill()
logo.draw(in: tile.insetBy(dx: 10, dy: 10))
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
