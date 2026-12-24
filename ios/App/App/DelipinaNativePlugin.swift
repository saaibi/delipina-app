import Capacitor
import Foundation
import GoogleSignIn
import QuickLook
import Security
import UIKit

private enum NativeFailure: Error { case invalidRequest, sessionStorage, invalidResponse }

private enum DelipinaSession {
    private static var query: [String: Any] { [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.delipina.app.session", kSecAttrAccount as String: "session"] }
    static func read() -> String? {
        var q = query; q[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
    static func save(_ value: String) throws {
        let attributes: [String: Any] = [kSecValueData as String: Data(value.utf8), kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let updated = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if updated == errSecItemNotFound {
            guard SecItemAdd(query.merging(attributes) { _, new in new } as CFDictionary, nil) == errSecSuccess else { throw NativeFailure.sessionStorage }
        } else if updated != errSecSuccess { throw NativeFailure.sessionStorage }
    }
    static func clear() { SecItemDelete(query as CFDictionary) }
}

@objc(DelipinaNativePlugin)
final class DelipinaNativePlugin: CAPPlugin, CAPBridgedPlugin, URLSessionTaskDelegate, QLPreviewControllerDataSource {
    let identifier = "DelipinaNativePlugin"
    let jsName = "DelipinaNative"
    let pluginMethods: [CAPPluginMethod] = [
        .init(name: "request", returnType: CAPPluginReturnPromise),
        .init(name: "signInGoogle", returnType: CAPPluginReturnPromise),
        .init(name: "openAttachment", returnType: CAPPluginReturnPromise),
        .init(name: "launchNotice", returnType: CAPPluginReturnPromise)
    ]
    private let origin = "https://delipina-app-z9br.onrender.com"
    private lazy var network: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 45
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()
    private var signingIn = false
    private var previewFile: URL?
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }

    private func perform(path: String, method: String, body: Any? = nil, headers: [String: String] = [:]) async throws -> [String: Any] {
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains("\\"), !path.contains("#"), ["GET", "POST", "PUT", "PATCH", "DELETE"].contains(method), let url = URL(string: origin + "/api" + path), url.host == "delipina-app-z9br.onrender.com", url.path.hasPrefix("/api/") else { throw NativeFailure.invalidRequest }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(origin, forHTTPHeaderField: "Origin")
        if let session = DelipinaSession.read() { request.setValue("session=" + session, forHTTPHeaderField: "Cookie") }
        for (key, value) in headers where key.lowercased() == "idempotency-key" && value.count <= 100 { request.setValue(value, forHTTPHeaderField: "Idempotency-Key") }
        if let body = body, method != "GET" {
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await network.data(for: request)
        guard let response = response as? HTTPURLResponse, data.count <= 16_000_000 else { throw NativeFailure.invalidResponse }
        if response.statusCode == 401 { DelipinaSession.clear() }
        if response.statusCode < 400, let cookie = response.value(forHTTPHeaderField: "Set-Cookie") {
            if let session = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": cookie], for: url).first(where: { $0.name == "session" }), session.value.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil { try DelipinaSession.save(session.value) }
        }
        if path == "/logout", response.statusCode < 400 {
            DelipinaSession.clear()
            await MainActor.run { GIDSignIn.sharedInstance.signOut() }
        }
        if (response.mimeType ?? "").contains("application/json") {
            return ["status": response.statusCode, "data": data.isEmpty ? NSNull() : try JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])]
        }
        return ["status": response.statusCode, "base64": data.base64EncodedString(), "mime": response.mimeType ?? "application/octet-stream"]
    }
    @objc func request(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(try await perform(path: call.getString("path") ?? "", method: call.getString("method") ?? "GET", body: call.getObject("body"), headers: call.getObject("headers") as? [String: String] ?? [:])) }
            catch { call.reject("No fue posible conectar con Delipiña. Revisa tu conexión e intenta nuevamente.") }
        }
    }
    @objc func signInGoogle(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard !self.signingIn, let presenter = self.bridge?.viewController, let clientID = Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String, clientID.hasSuffix(".apps.googleusercontent.com"), let serverID = Bundle.main.object(forInfoDictionaryKey: "GIDServerClientID") as? String else { call.reject("El acceso de Google para iPhone está pendiente de configuración."); return }
            self.signingIn = true
            GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID, serverClientID: serverID)
            GIDSignIn.sharedInstance.signIn(withPresenting: presenter) { result, error in
                guard error == nil, let token = result?.user.idToken?.tokenString else { self.signingIn = false; call.reject("No se completó el acceso con Google."); return }
                Task {
                    defer { DispatchQueue.main.async { self.signingIn = false } }
                    do {
                        let response = try await self.perform(path: "/auth/google", method: "POST", body: ["credential": token])
                        guard let status = response["status"] as? Int, status < 400, let user = response["data"] as? [String: Any] else {
                            call.reject((response["data"] as? [String: Any])?["error"] as? String ?? "No fue posible iniciar sesión."); return
                        }
                        call.resolve(user)
                    } catch { call.reject("No fue posible conectar con Delipiña.") }
                }
            }
        }
    }
    @objc func launchNotice(_ call: CAPPluginCall) { call.resolve([:]) }
    @objc func openAttachment(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? ""
        guard path.range(of: "^/(payments/[a-f0-9-]+/proof|invoices/[a-f0-9-]+/photo)$", options: .regularExpression) != nil else { call.reject("Comprobante no disponible."); return }
        Task {
            do {
                let response = try await perform(path: path, method: "GET")
                guard response["status"] as? Int == 200, let mime = response["mime"] as? String, ["image/jpeg", "image/png"].contains(mime), let encoded = response["base64"] as? String, let data = Data(base64Encoded: encoded) else { throw NativeFailure.invalidResponse }
                let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + (mime == "image/png" ? ".png" : ".jpg"))
                try data.write(to: file, options: [.atomic, .completeFileProtection])
                DispatchQueue.main.async {
                    if let old = self.previewFile { try? FileManager.default.removeItem(at: old) }
                    self.previewFile = file
                    let preview = QLPreviewController(); preview.dataSource = self
                    self.bridge?.viewController?.present(preview, animated: true)
                    call.resolve()
                }
            } catch { call.reject("No fue posible abrir el comprobante.") }
        }
    }
    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { previewFile == nil ? 0 : 1 }
    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { previewFile! as NSURL }
}

final class DelipinaViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(DelipinaNativePlugin()) }
}
