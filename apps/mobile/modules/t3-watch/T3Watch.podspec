Pod::Spec.new do |s|
  s.name = 'T3Watch'
  s.version = '0.0.0'
  s.summary = 'WatchConnectivity bridge for the T3 Code Apple Watch app.'
  s.description = 'Forwards Apple Watch actions into the T3 Code iPhone app.'
  s.homepage = 'https://t3tools.com'
  s.license = { :type => 'UNLICENSED' }
  s.author = { 'T3 Tools' => 'hello@t3tools.com' }
  s.platforms = { :ios => '18.0' }
  s.source = { :path => '.' }
  s.static_framework = true
  s.source_files = 'ios/**/*.{h,m,mm,swift}'
  s.swift_version = '5.9'
  s.frameworks = 'WatchConnectivity'
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end
