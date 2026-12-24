import AuthenticationServices
import Capacitor
import Foundation
import FirebaseCore
import FirebaseMessaging
import UserNotifications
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
final class DelipinaNativePlugin: CAPPlugin, CAPBridgedPlugin, URLSessionTaskDelegate, QLPreviewControllerDataSource, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    static weak var current: DelipinaNativePlugin?
    private var pushCall: CAPPluginCall?
    let identifier = "DelipinaNativePlugin"
    let jsName = "DelipinaNative"
    let pluginMethods: [CAPPluginMethod] = [
        .init(name: "request", returnType: CAPPluginReturnPromise),
        .init(name: "signInGoogle", returnType: CAPPluginReturnPromise),
        .init(name: "signInApple", returnType: CAPPluginReturnPromise),
        .init(name: "pushStatus", returnType: CAPPluginReturnPromise),
        .init(name: "pushToken", returnType: CAPPluginReturnPromise),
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
    private var appleAnchor: ASPresentationAnchor?
    private var appleCall: CAPPluginCall?
    private var appleNonce: String?
    private var appleDeleting = false
    private var appleController: ASAuthorizationController?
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
        if ["/logout", "/auth/account/delete", "/auth/apple/delete"].contains(path), response.statusCode < 400 {
            DelipinaSession.clear()
            await MainActor.run {
                GIDSignIn.sharedInstance.signOut()
                UNUserNotificationCenter.current().removeAllDeliveredNotifications()
                UIApplication.shared.applicationIconBadgeNumber = 0
                if FirebaseApp.app() != nil { Messaging.messaging().isAutoInitEnabled = false }
            }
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
    @objc func signInApple(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard !self.signingIn else { call.reject("Ya hay un acceso en curso."); return }
            guard let window = self.bridge?.viewController?.view.window else { call.reject("Vuelve a abrir el acceso con Apple."); return }
            self.appleAnchor = window
            self.signingIn = true
            self.appleCall = call
            self.appleDeleting = call.getBool("deleteAccount") ?? false
            Task {
                do {
                    let response = try await self.perform(path: "/auth/apple/challenge", method: "POST")
                    guard let status = response["status"] as? Int, status == 200, let body = response["data"] as? [String: Any], let nonce = body["nonce"] as? String else { throw NativeFailure.invalidResponse }
                    await MainActor.run {
                        self.appleNonce = nonce
                        let request = ASAuthorizationAppleIDProvider().createRequest()
                        request.requestedScopes = [.fullName, .email]
                        request.nonce = nonce
                        request.state = nonce
                        let controller = ASAuthorizationController(authorizationRequests: [request])
                        controller.delegate = self
                        controller.presentationContextProvider = self
                        self.appleController = controller
                        controller.performRequests()
                    }
                } catch { await MainActor.run { self.finishApple(error: "No fue posible conectar para iniciar sesión con Apple.") } }
            }
        }
    }
    private func finishApple(error: String? = nil, user: [String: Any]? = nil) {
        let call = appleCall
        appleCall = nil; appleNonce = nil; appleController = nil; appleAnchor = nil; signingIn = false
        if let user = user { call?.resolve(user) }
        else { call?.reject(error ?? "No se completó el acceso con Apple.") }
    }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return appleAnchor ?? ASPresentationAnchor()
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        finishApple(error: (error as? ASAuthorizationError)?.code == .canceled ? "Acceso con Apple cancelado." : "No se completó el acceso con Apple.")
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential, let data = credential.identityToken, let token = String(data: data, encoding: .utf8), let nonce = appleNonce, credential.state == nonce else { finishApple(error: "La respuesta de Apple no es válida."); return }
        let deleting = appleDeleting
        let code = credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        let name = credential.fullName.map { PersonNameComponentsFormatter().string(from: $0) } ?? ""
        Task {
            do {
                let response = try await perform(path: deleting ? "/auth/apple/delete" : "/auth/apple", method: "POST", body: ["credential": token, "nonce": nonce, "name": name, "code": code, "confirmation": deleting ? "ELIMINAR" : ""])
                guard let status = response["status"] as? Int, status < 400, let user = response["data"] as? [String: Any] else {
                    let error = (response["data"] as? [String: Any])?["error"] as? String ?? "No fue posible iniciar sesión."
                    await MainActor.run { self.finishApple(error: error) }; return
                }
                await MainActor.run { self.finishApple(user: user) }
            } catch { await MainActor.run { self.finishApple(error: "No fue posible conectar con Delipiña.") } }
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
    override func load() {
        Self.current = self
        UNUserNotificationCenter.current().delegate = UIApplication.shared.delegate as? AppDelegate
    }
    @objc func pushStatus(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            call.resolve(["granted": [.authorized,.provisional,.ephemeral].contains(settings.authorizationStatus),"configured":FirebaseApp.app() != nil])
        }
    }
    @objc func pushToken(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard FirebaseApp.app() != nil else { call.reject("Firebase iOS está pendiente de configuración."); return }
            guard self.pushCall == nil else { call.reject("Ya hay una activación de notificaciones en curso."); return }
            self.pushCall = call
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert,.badge,.sound]) { granted,error in
                DispatchQueue.main.async {
                    guard granted, error == nil else { self.pushCall = nil; call.reject("Habilita las notificaciones de Delipiña en Ajustes del iPhone."); return }
                    Messaging.messaging().isAutoInitEnabled = true
                    if UIApplication.shared.isRegisteredForRemoteNotifications && Messaging.messaging().apnsToken != nil { self.apnsRegistered(error: nil) }
                    else { UIApplication.shared.registerForRemoteNotifications() }
                    DispatchQueue.main.asyncAfter(deadline: .now()+30) {
                        if self.pushCall === call { self.pushCall = nil; call.reject("Apple no respondió al registro de notificaciones. Intenta nuevamente.") }
                    }
                }
            }
        }
    }
    func apnsRegistered(error: Error?) {
        guard let call = pushCall else { return }
        if error != nil { pushCall = nil; call.reject("No fue posible registrar las notificaciones con Apple."); return }
        Messaging.messaging().token { token,error in
            DispatchQueue.main.async {
                guard self.pushCall === call else { return }
                self.pushCall = nil
                guard error == nil, let token = token else { call.reject("Firebase no pudo obtener el token de notificaciones."); return }
                let defaults = UserDefaults.standard
                var key = defaults.string(forKey: "delipina.push.device")
                if key == nil { key = (UUID().uuidString+UUID().uuidString).replacingOccurrences(of: "-",with: "").lowercased(); defaults.set(key,forKey: "delipina.push.device") }
                call.resolve(["token":token,"deviceKey":key!,"platform":"ios"])
            }
        }
    }
    func tokenChanged() {
        DispatchQueue.main.async { if self.pushCall == nil { self.notifyListeners("pushTokenChanged",data: [:]) } }
    }
    func handleNotice(_ notice: [String:Any]) {
        let action = notice["action"] as? String ?? ""
        guard ["confirm","reject"].contains(action), let target = notice["target_id"] as? String, UUID(uuidString:target) != nil, let id = notice["id"] as? String else { notifyListeners("notificationAction",data:notice); return }
        Task {
            let response = try? await perform(path: "/orders/"+target+"/action",method:"POST",body:["action":action,"notificationId":id,"revision":Int(notice["revision"] as? String ?? "") ?? 0])
            await MainActor.run {
                self.notifyListeners("refresh",data:[:])
                self.notifyListeners("notificationAction",data:notice)
                if (response?["status"] as? Int ?? 500) >= 400, let message = (response?["data"] as? [String:Any])?["error"] as? String {
                    let alert=UIAlertController(title:"No se completó la acción",message:message,preferredStyle:.alert)
                    alert.addAction(UIAlertAction(title:"Entendido",style:.default)); self.bridge?.viewController?.present(alert,animated:true)
                }
            }
        }
    }
    @objc func launchNotice(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let delegate = UIApplication.shared.delegate as? AppDelegate
            let notice = delegate?.pendingNotice
            delegate?.pendingNotice = nil
            if let notice = notice, ["confirm","reject"].contains(notice["action"] as? String ?? "") { self.handleNotice(notice); call.resolve([:]) }
            else { call.resolve(notice ?? [:]) }
        }
    }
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
